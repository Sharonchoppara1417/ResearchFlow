const dns = require("node:dns");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const { GoogleGenAI } = require("@google/genai");
const { createDatabase } = require("./database");

require("dotenv").config({ path: path.join(__dirname, ".env") });
dns.setDefaultResultOrder("ipv4first");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requiredText(value, label, { min = 1, max = 5000 } = {}) {
  if (typeof value !== "string") {
    throw new HttpError(400, `${label} must be a string.`);
  }

  const text = value.trim();
  if (text.length < min || text.length > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max} characters.`);
  }
  return text;
}

function optionalText(value, label, max = 5000) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.trim().length > max) {
    throw new HttpError(400, `${label} must be a string of at most ${max} characters.`);
  }
  return value.trim();
}

function recordId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, "A valid record ID is required.");
  }
  return id;
}

function optionalRecordId(value) {
  if (value === undefined || value === null || value === "") return undefined;
  return recordId(value);
}

function booleanValue(value, label) {
  if (typeof value !== "boolean") {
    throw new HttpError(400, `${label} must be a boolean.`);
  }
  return value ? 1 : 0;
}

function optionalImportId(value) {
  if (value === undefined || value === null || value === "") return undefined;
  return optionalRecordId(value);
}

function getProject(db, id) {
  return db.prepare(
    "SELECT id, name, category, priority, status FROM projects WHERE id = ?"
  ).get(id);
}

function getTask(db, id) {
  const task = db.prepare(`
    SELECT tasks.id, tasks.title, projects.name AS project,
           projects.id AS projectId, tasks.completed
    FROM tasks
    JOIN projects ON projects.id = tasks.project_id
    WHERE tasks.id = ?
  `).get(id);
  return task ? { ...task, completed: Boolean(task.completed) } : undefined;
}

function getWorkspace(db) {
  const projects = db.prepare(
    "SELECT id, name, category, priority, status FROM projects ORDER BY id"
  ).all();
  const tasks = db.prepare(`
    SELECT tasks.id, tasks.title, projects.name AS project,
           projects.id AS projectId, tasks.completed
    FROM tasks
    JOIN projects ON projects.id = tasks.project_id
    ORDER BY tasks.id
  `).all().map((task) => ({ ...task, completed: Boolean(task.completed) }));
  const notes = db.prepare(
    "SELECT id, title, category, date, color, content FROM notes ORDER BY id DESC"
  ).all();
  const areas = db.prepare(
    "SELECT id, name, description, category FROM areas ORDER BY id"
  ).all();
  const resources = db.prepare(
    "SELECT id, title, url, category FROM resources ORDER BY id"
  ).all();
  const savedSettings = db.prepare(
    "SELECT profile, theme FROM user_settings WHERE id = 1"
  ).get();
  const messages = db.prepare(`
    SELECT qassist_messages.id, qassist_messages.role AS type, qassist_messages.text,
           qassist_messages.created_at AS createdAt
    FROM qassist_messages
    JOIN qassist_conversations ON qassist_conversations.id = qassist_messages.conversation_id
    ORDER BY qassist_messages.id
  `).all();
  const initialized = db.prepare(
    "SELECT value FROM workspace_meta WHERE key = 'initial_import_complete'"
  ).get();
  const isEmpty = db.prepare(`
    SELECT (
      (SELECT COUNT(*) FROM projects) +
      (SELECT COUNT(*) FROM tasks) +
      (SELECT COUNT(*) FROM notes) +
      (SELECT COUNT(*) FROM areas) +
      (SELECT COUNT(*) FROM resources) +
      (SELECT COUNT(*) FROM qassist_messages)
    ) AS record_count
  `).get().record_count === 0;

  return {
    projects,
    tasks,
    notes,
    areas,
    resources,
    settings: savedSettings || { profile: "User", theme: "dark" },
    messages,
    needsImport: !initialized && isEmpty,
  };
}

function validateProject(input) {
  return {
    name: requiredText(input.name, "Project name", { min: 2, max: 120 }),
    category: requiredText(input.category || "Work", "Project category", { max: 80 }),
    priority: requiredText(input.priority || "Medium", "Project priority", { max: 20 }),
  };
}

function validateArea(input) {
  return {
    name: requiredText(input.name, "Area name", { min: 2, max: 120 }),
    description: optionalText(input.description, "Area description", 1000),
    category: requiredText(input.category || "Personal", "Area category", { max: 80 }),
  };
}

function validateNote(input) {
  return {
    title: requiredText(input.title, "Note title", { min: 1, max: 240 }),
    category: requiredText(input.category || "Personal", "Note category", { max: 80 }),
    date: requiredText(input.date || "Today", "Note date", { max: 80 }),
    color: requiredText(input.color || "blue", "Note color", { max: 40 }),
    content: optionalText(input.content, "Note content", 20000),
  };
}

function validateResource(input) {
  const title = requiredText(input.title, "Resource title", { min: 2, max: 240 });
  const url = requiredText(input.url, "Resource URL", { max: 2048 });
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new HttpError(400, "Enter a valid http or https resource URL.");
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new HttpError(400, "Enter a valid http or https resource URL.");
  }
  return {
    title,
    url: parsedUrl.toString(),
    category: requiredText(input.category || "Other", "Resource category", { max: 80 }),
  };
}

function getProjectId(db, input) {
  const projectId = optionalRecordId(input.projectId);
  if (projectId !== undefined) {
    if (!getProject(db, projectId)) {
      throw new HttpError(400, "Choose an existing project for this task.");
    }
    return projectId;
  }

  const projectName = requiredText(input.project, "Task project", { max: 120 });
  const project = db.prepare(
    "SELECT id FROM projects WHERE name = ? ORDER BY id LIMIT 1"
  ).get(projectName);
  if (!project) {
    throw new HttpError(400, "Choose an existing project for this task.");
  }
  return project.id;
}

function validateTask(input, db) {
  return {
    title: requiredText(input.title, "Task title", { min: 2, max: 240 }),
    projectId: getProjectId(db, input),
    completed: input.completed === undefined ? 0 : booleanValue(input.completed, "Task completion"),
  };
}

function saveSettings(db, input) {
  const current = db.prepare(
    "SELECT profile, theme FROM user_settings WHERE id = 1"
  ).get() || { profile: "User", theme: "dark" };
  const profile = input.profile === undefined
    ? current.profile
    : requiredText(input.profile, "Profile name", { min: 1, max: 120 });
  const theme = input.theme === undefined
    ? current.theme
    : requiredText(input.theme, "Theme", { max: 10 });

  if (!["dark", "light"].includes(theme)) {
    throw new HttpError(400, "Theme must be either dark or light.");
  }

  db.prepare(`
    INSERT INTO user_settings (id, profile, theme)
    VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      profile = excluded.profile,
      theme = excluded.theme,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  `).run(profile, theme);
  markWorkspaceInitialized(db);

  return { profile, theme };
}

function transaction(db, action) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = action();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function markWorkspaceInitialized(db) {
  db.prepare(`
    INSERT INTO workspace_meta (key, value)
    VALUES ('initial_import_complete', 'true')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run();
}

function validateImportedArray(value, label) {
  if (!Array.isArray(value)) {
    throw new HttpError(400, `${label} must be an array.`);
  }
  return value;
}

function importWorkspace(db, input, { insideTransaction = false, force = false } = {}) {
  const projects = validateImportedArray(input.projects, "Projects");
  const tasks = validateImportedArray(input.tasks, "Tasks");
  const notes = validateImportedArray(input.notes, "Notes");
  const areas = validateImportedArray(input.areas, "Areas");
  const resources = validateImportedArray(input.resources, "Resources");
  const messages = validateImportedArray(input.messages, "Messages");

  const insertData = () => {
    const projectIds = new Map();
    const insertProjectWithId = db.prepare(`
      INSERT INTO projects (id, name, category, priority, status)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertProject = db.prepare(`
      INSERT INTO projects (name, category, priority, status)
      VALUES (?, ?, ?, ?)
    `);

    for (const source of projects) {
      const project = validateProject(source);
      const id = optionalImportId(source.id);
      const result = id === undefined
        ? insertProject.run(project.name, project.category, project.priority, optionalText(source.status, "Project status", 40) || "Not Started")
        : insertProjectWithId.run(id, project.name, project.category, project.priority, optionalText(source.status, "Project status", 40) || "Not Started");
      const insertedId = id === undefined ? Number(result.lastInsertRowid) : id;
      if (source.id !== undefined) projectIds.set(String(source.id), insertedId);
    }

    for (const source of tasks) {
      const taskInput = { ...source };
      if (taskInput.projectId !== undefined) {
        taskInput.projectId = projectIds.get(String(taskInput.projectId)) || taskInput.projectId;
      }
      const task = validateTask(taskInput, db);
      const id = optionalImportId(source.id);
      if (id === undefined) {
        db.prepare(
          "INSERT INTO tasks (title, project_id, completed) VALUES (?, ?, ?)"
        ).run(task.title, task.projectId, task.completed);
      } else {
        db.prepare(
          "INSERT INTO tasks (id, title, project_id, completed) VALUES (?, ?, ?, ?)"
        ).run(id, task.title, task.projectId, task.completed);
      }
    }

    for (const source of notes) {
      const note = validateNote(source);
      const id = optionalImportId(source.id);
      if (id === undefined) {
        db.prepare(`
          INSERT INTO notes (title, category, date, color, content)
          VALUES (?, ?, ?, ?, ?)
        `).run(note.title, note.category, note.date, note.color, note.content);
      } else {
        db.prepare(`
          INSERT INTO notes (id, title, category, date, color, content)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, note.title, note.category, note.date, note.color, note.content);
      }
    }

    for (const source of areas) {
      const area = validateArea(source);
      const id = optionalImportId(source.id);
      if (id === undefined) {
        db.prepare(
          "INSERT INTO areas (name, description, category) VALUES (?, ?, ?)"
        ).run(area.name, area.description, area.category);
      } else {
        db.prepare(
          "INSERT INTO areas (id, name, description, category) VALUES (?, ?, ?, ?)"
        ).run(id, area.name, area.description, area.category);
      }
    }

    for (const source of resources) {
      const resource = validateResource(source);
      const id = optionalImportId(source.id);
      if (id === undefined) {
        db.prepare(
          "INSERT INTO resources (title, url, category) VALUES (?, ?, ?)"
        ).run(resource.title, resource.url, resource.category);
      } else {
        db.prepare(
          "INSERT INTO resources (id, title, url, category) VALUES (?, ?, ?, ?)"
        ).run(id, resource.title, resource.url, resource.category);
      }
    }

    const settings = input.settings || {};
    saveSettings(db, {
      profile: settings.profile || "User",
      theme: settings.theme || "dark",
    });

    if (messages.length > 0) {
      db.prepare("INSERT INTO qassist_conversations (id, title) VALUES (1, 'QAssist')").run();
      const insertMessage = db.prepare(`
        INSERT INTO qassist_messages (conversation_id, role, text)
        VALUES (1, ?, ?)
      `);
      for (const message of messages) {
        if (!message || !["user", "assistant"].includes(message.type)) {
          throw new HttpError(400, "A QAssist message has an invalid type.");
        }
        insertMessage.run(
          message.type,
          requiredText(message.text, "QAssist message", { max: 20000 })
        );
      }
    }

    markWorkspaceInitialized(db);
    return { imported: true };
  };

  const importIfEmpty = () => {
    const initialized = db.prepare(
      "SELECT value FROM workspace_meta WHERE key = 'initial_import_complete'"
    ).get();
    const isEmpty = db.prepare(`
      SELECT (
        (SELECT COUNT(*) FROM projects) +
        (SELECT COUNT(*) FROM tasks) +
        (SELECT COUNT(*) FROM notes) +
        (SELECT COUNT(*) FROM areas) +
        (SELECT COUNT(*) FROM resources) +
        (SELECT COUNT(*) FROM qassist_messages)
      ) AS record_count
    `).get().record_count === 0;

    if (!force && (initialized || !isEmpty)) {
      return { imported: false, reason: "database_not_empty" };
    }
    return insertData();
  };

  return insideTransaction ? importIfEmpty() : transaction(db, importIfEmpty);
}

function ensureConversation(db) {
  db.prepare(
    "INSERT INTO qassist_conversations (id, title) VALUES (1, 'QAssist') ON CONFLICT(id) DO NOTHING"
  ).run();
}

function insertChatMessage(db, role, text) {
  ensureConversation(db);
  db.prepare(
    "INSERT INTO qassist_messages (conversation_id, role, text) VALUES (1, ?, ?)"
  ).run(role, text);
  db.prepare(`
    UPDATE qassist_conversations
    SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE id = 1
  `).run();
  markWorkspaceInitialized(db);
}

function createGeminiResponder() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return async () => {
      throw new HttpError(503, "QAssist is not configured. Set GEMINI_API_KEY in server/.env.");
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  return async (message) => {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: `
You are QAssist, a friendly learning assistant inside ResearchFlow.

The user asked:
${message}

Explain the answer in simple, beginner-friendly English.

Follow these formatting rules:

1. Start with a clear title.
2. Explain what the topic means.
3. Explain why it is used.
4. Use numbered steps when appropriate.
5. Use bullet points for important information.
6. Give a simple real-life example.
7. Give a software development example for technical topics when useful.
8. Explain difficult technical words simply.
9. Keep paragraphs short.
10. End with a short Key Takeaway.

Important:
- Use Markdown headings and lists.
- Avoid long continuous paragraphs.
- Do not repeat information.
- Do not force unnecessary sections for simple questions.
- Keep answers easy to understand.
`,
        });
        return response.text;
      } catch (error) {
        const status = error.status || error.code;
        const networkErrors = [
          "ENOTFOUND",
          "EAI_AGAIN",
          "ECONNRESET",
          "ETIMEDOUT",
          "UND_ERR_CONNECT_TIMEOUT",
        ];
        const retryable = [429, 500, 502, 503, 504].includes(status) ||
          networkErrors.includes(status) ||
          networkErrors.includes(error.cause?.code);

        if (!retryable || attempt === maxAttempts) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
      }
    }
    throw new Error("QAssist could not complete the request.");
  };
}

function createApp({ db, generateAIResponse = createGeminiResponder() } = {}) {
  if (!db) throw new Error("A SQLite database connection is required.");

  const app = express();
  const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
  }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/", (req, res) => {
    res.send("ResearchFlow AI Backend is running!");
  });

  app.get("/api/health", (req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok", database: "connected" });
  });

  app.get("/api/workspace", (req, res) => {
    res.json(getWorkspace(db));
  });

  app.post("/api/workspace/import", (req, res) => {
    res.json(importWorkspace(db, req.body || {}));
  });

  app.post("/api/workspace/reset", (req, res) => {
    const payload = req.body || {};
    const resetData = {
      projects: payload.projects,
      tasks: payload.tasks,
      notes: payload.notes,
      areas: payload.areas,
      resources: payload.resources,
      messages: [],
      settings: { profile: "User", theme: "dark" },
    };

    transaction(db, () => {
      db.exec(`
        DELETE FROM qassist_conversations;
        DELETE FROM notes;
        DELETE FROM projects;
        DELETE FROM areas;
        DELETE FROM resources;
        DELETE FROM user_settings;
      `);
      importWorkspace(db, resetData, { insideTransaction: true, force: true });
    });

    res.json(getWorkspace(db));
  });

  app.get("/api/projects", (req, res) => {
    res.json(getWorkspace(db).projects);
  });

  app.post("/api/projects", (req, res) => {
    const project = validateProject(req.body || {});
    const result = db.prepare(`
      INSERT INTO projects (name, category, priority, status)
      VALUES (?, ?, ?, ?)
    `).run(project.name, project.category, project.priority, "Not Started");
    markWorkspaceInitialized(db);
    res.status(201).json(getProject(db, Number(result.lastInsertRowid)));
  });

  app.put("/api/projects/:id", (req, res) => {
    const id = recordId(req.params.id);
    if (!getProject(db, id)) throw new HttpError(404, "Project not found.");
    const project = validateProject(req.body || {});
    db.prepare(`
      UPDATE projects
      SET name = ?, category = ?, priority = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(project.name, project.category, project.priority, id);
    markWorkspaceInitialized(db);
    res.json(getProject(db, id));
  });

  app.delete("/api/projects/:id", (req, res) => {
    const id = recordId(req.params.id);
    const result = db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    if (result.changes === 0) throw new HttpError(404, "Project not found.");
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.get("/api/tasks", (req, res) => {
    res.json(getWorkspace(db).tasks);
  });

  app.post("/api/tasks", (req, res) => {
    const task = validateTask(req.body || {}, db);
    const result = db.prepare(
      "INSERT INTO tasks (title, project_id, completed) VALUES (?, ?, ?)"
    ).run(task.title, task.projectId, task.completed);
    markWorkspaceInitialized(db);
    res.status(201).json(getTask(db, Number(result.lastInsertRowid)));
  });

  app.put("/api/tasks/:id", (req, res) => {
    const id = recordId(req.params.id);
    const current = getTask(db, id);
    if (!current) throw new HttpError(404, "Task not found.");
    const task = validateTask({
      title: req.body?.title ?? current.title,
      projectId: req.body?.projectId ?? current.projectId,
      completed: req.body?.completed ?? current.completed,
    }, db);
    db.prepare(`
      UPDATE tasks
      SET title = ?, project_id = ?, completed = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(task.title, task.projectId, task.completed, id);
    markWorkspaceInitialized(db);
    res.json(getTask(db, id));
  });

  app.delete("/api/tasks/:id", (req, res) => {
    const result = db.prepare("DELETE FROM tasks WHERE id = ?").run(recordId(req.params.id));
    if (result.changes === 0) throw new HttpError(404, "Task not found.");
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.get("/api/notes", (req, res) => {
    res.json(getWorkspace(db).notes);
  });

  app.post("/api/notes", (req, res) => {
    const note = validateNote(req.body || {});
    const result = db.prepare(`
      INSERT INTO notes (title, category, date, color, content)
      VALUES (?, ?, ?, ?, ?)
    `).run(note.title, note.category, note.date, note.color, note.content);
    markWorkspaceInitialized(db);
    res.status(201).json(
      db.prepare("SELECT id, title, category, date, color, content FROM notes WHERE id = ?")
        .get(Number(result.lastInsertRowid))
    );
  });

  app.put("/api/notes/:id", (req, res) => {
    const id = recordId(req.params.id);
    const current = db.prepare("SELECT * FROM notes WHERE id = ?").get(id);
    if (!current) throw new HttpError(404, "Note not found.");
    const note = validateNote({
      title: req.body?.title ?? current.title,
      category: req.body?.category ?? current.category,
      date: req.body?.date ?? current.date,
      color: req.body?.color ?? current.color,
      content: req.body?.content ?? current.content,
    });
    db.prepare(`
      UPDATE notes
      SET title = ?, category = ?, date = ?, color = ?, content = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(note.title, note.category, note.date, note.color, note.content, id);
    markWorkspaceInitialized(db);
    res.json(
      db.prepare("SELECT id, title, category, date, color, content FROM notes WHERE id = ?")
        .get(id)
    );
  });

  app.delete("/api/notes/:id", (req, res) => {
    const result = db.prepare("DELETE FROM notes WHERE id = ?").run(recordId(req.params.id));
    if (result.changes === 0) throw new HttpError(404, "Note not found.");
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.get("/api/areas", (req, res) => {
    res.json(getWorkspace(db).areas);
  });

  app.post("/api/areas", (req, res) => {
    const area = validateArea(req.body || {});
    const result = db.prepare(
      "INSERT INTO areas (name, description, category) VALUES (?, ?, ?)"
    ).run(area.name, area.description, area.category);
    markWorkspaceInitialized(db);
    res.status(201).json(
      db.prepare("SELECT id, name, description, category FROM areas WHERE id = ?")
        .get(Number(result.lastInsertRowid))
    );
  });

  app.put("/api/areas/:id", (req, res) => {
    const id = recordId(req.params.id);
    const current = db.prepare("SELECT * FROM areas WHERE id = ?").get(id);
    if (!current) throw new HttpError(404, "Area not found.");
    const area = validateArea({
      name: req.body?.name ?? current.name,
      description: req.body?.description ?? current.description,
      category: req.body?.category ?? current.category,
    });
    db.prepare(`
      UPDATE areas
      SET name = ?, description = ?, category = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(area.name, area.description, area.category, id);
    markWorkspaceInitialized(db);
    res.json({ id, ...area });
  });

  app.delete("/api/areas/:id", (req, res) => {
    const result = db.prepare("DELETE FROM areas WHERE id = ?").run(recordId(req.params.id));
    if (result.changes === 0) throw new HttpError(404, "Area not found.");
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.get("/api/resources", (req, res) => {
    res.json(getWorkspace(db).resources);
  });

  app.post("/api/resources", (req, res) => {
    const resource = validateResource(req.body || {});
    const result = db.prepare(
      "INSERT INTO resources (title, url, category) VALUES (?, ?, ?)"
    ).run(resource.title, resource.url, resource.category);
    markWorkspaceInitialized(db);
    res.status(201).json(
      db.prepare("SELECT id, title, url, category FROM resources WHERE id = ?")
        .get(Number(result.lastInsertRowid))
    );
  });

  app.put("/api/resources/:id", (req, res) => {
    const id = recordId(req.params.id);
    const current = db.prepare("SELECT * FROM resources WHERE id = ?").get(id);
    if (!current) throw new HttpError(404, "Resource not found.");
    const resource = validateResource({
      title: req.body?.title ?? current.title,
      url: req.body?.url ?? current.url,
      category: req.body?.category ?? current.category,
    });
    db.prepare(`
      UPDATE resources
      SET title = ?, url = ?, category = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ?
    `).run(resource.title, resource.url, resource.category, id);
    markWorkspaceInitialized(db);
    res.json({ id, ...resource });
  });

  app.delete("/api/resources/:id", (req, res) => {
    const result = db.prepare("DELETE FROM resources WHERE id = ?").run(recordId(req.params.id));
    if (result.changes === 0) throw new HttpError(404, "Resource not found.");
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.get("/api/settings", (req, res) => {
    res.json(db.prepare(
      "SELECT profile, theme FROM user_settings WHERE id = 1"
    ).get() || { profile: "User", theme: "dark" });
  });

  app.put("/api/settings", (req, res) => {
    res.json(saveSettings(db, req.body || {}));
  });

  app.get("/api/messages", (req, res) => {
    res.json(getWorkspace(db).messages);
  });

  app.delete("/api/messages", (req, res) => {
    db.prepare("DELETE FROM qassist_conversations").run();
    markWorkspaceInitialized(db);
    res.status(204).end();
  });

  app.post("/api/chat", async (req, res) => {
    const message = requiredText(req.body?.message, "Message", { max: 20000 });
    insertChatMessage(db, "user", message);

    try {
      const reply = await generateAIResponse(message);
      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("QAssist returned an empty response.");
      }
      insertChatMessage(db, "assistant", reply.trim());
      res.json({ reply: reply.trim() });
    } catch (error) {
      const publicMessage = error.status === 503
        ? error.message
        : "QAssist is temporarily unavailable. Please try again shortly.";
      insertChatMessage(db, "assistant", publicMessage);
      if (error.status !== 503) {
        console.error("Gemini API Error:", error.message);
      }
      res.status(503).json({ error: publicMessage });
    }
  });

  app.use("/api", (req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
      return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error("Request failed:", error.message);
    return res.status(status).json({
      error: status >= 500 ? "An unexpected server error occurred." : error.message,
    });
  });

  return app;
}

function startServer() {
  const databasePath = process.env.DATABASE_PATH
    ? path.resolve(__dirname, process.env.DATABASE_PATH)
    : path.join(__dirname, "data", "researchflow.sqlite");
  const db = createDatabase(databasePath);
  const app = createApp({ db });
  const port = Number(process.env.PORT || 5000);
  const host = process.env.HOST || "127.0.0.1";

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }

  const server = app.listen(port, host, () => {
    console.log(`ResearchFlow API listening on http://${host}:${port}`);
    console.log(`SQLite database: ${databasePath}`);
  });

  function close() {
    server.close(() => db.close());
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  return { app, server, db };
}

if (require.main === module) {
  startServer();
}

module.exports = {
  createApp,
  createGeminiResponder,
  getWorkspace,
  importWorkspace,
  startServer,
};
