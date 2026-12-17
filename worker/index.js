class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(data, status = 200) {
  return Response.json(data, { status });
}

function noContent() {
  return new Response(null, { status: 204 });
}

function statement(db, sql, params = []) {
  const prepared = db.prepare(sql);
  return params.length ? prepared.bind(...params) : prepared;
}

async function first(db, sql, ...params) {
  return statement(db, sql, params).first();
}

async function all(db, sql, ...params) {
  const result = await statement(db, sql, params).all();
  return result.results;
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

function optionalImportId(value) {
  return optionalRecordId(value);
}

function booleanValue(value, label) {
  if (typeof value !== "boolean") {
    throw new HttpError(400, `${label} must be a boolean.`);
  }
  return value ? 1 : 0;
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

function getProjectId(input, projects) {
  const projectId = optionalRecordId(input.projectId);
  if (projectId !== undefined) {
    if (!projects.some((project) => project.id === projectId)) {
      throw new HttpError(400, "Choose an existing project for this task.");
    }
    return projectId;
  }

  const projectName = requiredText(input.project, "Task project", { max: 120 });
  const project = projects.find((item) => item.name === projectName);
  if (!project) {
    throw new HttpError(400, "Choose an existing project for this task.");
  }
  return project.id;
}

function validateTask(input, projects) {
  return {
    title: requiredText(input.title, "Task title", { min: 2, max: 240 }),
    projectId: getProjectId(input, projects),
    completed: input.completed === undefined ? 0 : booleanValue(input.completed, "Task completion"),
  };
}

async function getWorkspace(db) {
  const [projects, tasks, notes, areas, resources, savedSettings, messages, initialized, count] =
    await Promise.all([
      all(db, "SELECT id, name, category, priority, status FROM projects ORDER BY id"),
      all(db, `
        SELECT tasks.id, tasks.title, projects.name AS project,
               projects.id AS projectId, tasks.completed
        FROM tasks
        JOIN projects ON projects.id = tasks.project_id
        ORDER BY tasks.id
      `),
      all(db, "SELECT id, title, category, date, color, content FROM notes ORDER BY id DESC"),
      all(db, "SELECT id, name, description, category FROM areas ORDER BY id"),
      all(db, "SELECT id, title, url, category FROM resources ORDER BY id"),
      first(db, "SELECT profile, theme FROM user_settings WHERE id = 1"),
      all(db, `
        SELECT qassist_messages.id, qassist_messages.role AS type, qassist_messages.text,
               qassist_messages.created_at AS createdAt
        FROM qassist_messages
        JOIN qassist_conversations ON qassist_conversations.id = qassist_messages.conversation_id
        ORDER BY qassist_messages.id
      `),
      first(db, "SELECT value FROM workspace_meta WHERE key = 'initial_import_complete'"),
      first(db, `
        SELECT (
          (SELECT COUNT(*) FROM projects) +
          (SELECT COUNT(*) FROM tasks) +
          (SELECT COUNT(*) FROM notes) +
          (SELECT COUNT(*) FROM areas) +
          (SELECT COUNT(*) FROM resources) +
          (SELECT COUNT(*) FROM qassist_messages)
        ) AS record_count
      `),
    ]);

  return {
    projects,
    tasks: tasks.map((task) => ({ ...task, completed: Boolean(task.completed) })),
    notes,
    areas,
    resources,
    settings: savedSettings || { profile: "User", theme: "dark" },
    messages,
    needsImport: !initialized && count.record_count === 0,
  };
}

async function saveSettings(db, input) {
  const current = await first(db, "SELECT profile, theme FROM user_settings WHERE id = 1") ||
    { profile: "User", theme: "dark" };
  const profile = input.profile === undefined
    ? current.profile
    : requiredText(input.profile, "Profile name", { min: 1, max: 120 });
  const theme = input.theme === undefined
    ? current.theme
    : requiredText(input.theme, "Theme", { max: 10 });

  if (!["dark", "light"].includes(theme)) {
    throw new HttpError(400, "Theme must be either dark or light.");
  }

  await db.batch([
    statement(db, `
      INSERT INTO user_settings (id, profile, theme)
      VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        profile = excluded.profile,
        theme = excluded.theme,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `, [profile, theme]),
    statement(db, `
      INSERT INTO workspace_meta (key, value)
      VALUES ('initial_import_complete', 'true')
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `),
  ]);
  return { profile, theme };
}

function requireArray(value, label) {
  if (!Array.isArray(value)) {
    throw new HttpError(400, `${label} must be an array.`);
  }
  return value;
}

async function nextId(db, table) {
  const row = await first(db, `
    SELECT MAX(
      COALESCE((SELECT MAX(id) FROM ${table}), 0),
      COALESCE((SELECT seq FROM sqlite_sequence WHERE name = ?), 0)
    ) AS last_id
  `, table);
  return Number(row.last_id) + 1;
}

function insertStatement(db, table, columns, values, gateToken) {
  const names = columns.join(", ");
  const placeholders = values.map(() => "?").join(", ");
  if (!gateToken) {
    return statement(db, `INSERT INTO ${table} (${names}) VALUES (${placeholders})`, values);
  }
  return statement(db, `
    INSERT INTO ${table} (${names})
    SELECT ${placeholders}
    WHERE EXISTS (
      SELECT 1 FROM workspace_meta
      WHERE key = 'initial_import_lock' AND value = ?
    )
  `, [...values, gateToken]);
}

async function buildImportStatements(db, input, { gateToken, forceReset = false } = {}) {
  const projectInputs = requireArray(input.projects, "Projects");
  const taskInputs = requireArray(input.tasks, "Tasks");
  const noteInputs = requireArray(input.notes, "Notes");
  const areaInputs = requireArray(input.areas, "Areas");
  const resourceInputs = requireArray(input.resources, "Resources");
  const messageInputs = requireArray(input.messages, "Messages");

  const projectIds = new Map();
  const projectRows = [];
  let nextProject = await nextId(db, "projects");
  for (const source of projectInputs) {
    const project = validateProject(source);
    const providedId = optionalImportId(source.id);
    const id = providedId ?? nextProject;
    if (providedId === undefined || providedId >= nextProject) nextProject = id + 1;
    projectRows.push({ id, ...project, status: optionalText(source.status, "Project status", 40) || "Not Started" });
    if (source.id !== undefined) projectIds.set(String(source.id), id);
  }

  const existingProjects = forceReset
    ? []
    : await all(db, "SELECT id, name FROM projects ORDER BY id");
  const knownProjects = [...existingProjects, ...projectRows]
    .sort((left, right) => left.id - right.id);
  const statements = [];

  for (const project of projectRows) {
    statements.push(insertStatement(
      db,
      "projects",
      ["id", "name", "category", "priority", "status"],
      [project.id, project.name, project.category, project.priority, project.status],
      gateToken
    ));
  }

  let nextTask = await nextId(db, "tasks");
  for (const source of taskInputs) {
    const inputTask = { ...source };
    if (inputTask.projectId !== undefined) {
      inputTask.projectId = projectIds.get(String(inputTask.projectId)) ?? inputTask.projectId;
    }
    const task = validateTask(inputTask, knownProjects);
    const providedId = optionalImportId(source.id);
    const id = providedId ?? nextTask;
    if (providedId === undefined || providedId >= nextTask) nextTask = id + 1;
    statements.push(insertStatement(
      db,
      "tasks",
      ["id", "title", "project_id", "completed"],
      [id, task.title, task.projectId, task.completed],
      gateToken
    ));
  }

  let nextNote = await nextId(db, "notes");
  for (const source of noteInputs) {
    const note = validateNote(source);
    const providedId = optionalImportId(source.id);
    const id = providedId ?? nextNote;
    if (providedId === undefined || providedId >= nextNote) nextNote = id + 1;
    statements.push(insertStatement(
      db,
      "notes",
      ["id", "title", "category", "date", "color", "content"],
      [id, note.title, note.category, note.date, note.color, note.content],
      gateToken
    ));
  }

  let nextArea = await nextId(db, "areas");
  for (const source of areaInputs) {
    const area = validateArea(source);
    const providedId = optionalImportId(source.id);
    const id = providedId ?? nextArea;
    if (providedId === undefined || providedId >= nextArea) nextArea = id + 1;
    statements.push(insertStatement(
      db,
      "areas",
      ["id", "name", "description", "category"],
      [id, area.name, area.description, area.category],
      gateToken
    ));
  }

  let nextResource = await nextId(db, "resources");
  for (const source of resourceInputs) {
    const resource = validateResource(source);
    const providedId = optionalImportId(source.id);
    const id = providedId ?? nextResource;
    if (providedId === undefined || providedId >= nextResource) nextResource = id + 1;
    statements.push(insertStatement(
      db,
      "resources",
      ["id", "title", "url", "category"],
      [id, resource.title, resource.url, resource.category],
      gateToken
    ));
  }

  const settings = input.settings || {};
  const profile = requiredText(settings.profile || "User", "Profile name", { min: 1, max: 120 });
  const theme = requiredText(settings.theme || "dark", "Theme", { max: 10 });
  if (!["dark", "light"].includes(theme)) {
    throw new HttpError(400, "Theme must be either dark or light.");
  }
  statements.push(insertStatement(
    db,
    "user_settings",
    ["id", "profile", "theme"],
    [1, profile, theme],
    gateToken
  ));

  if (messageInputs.length > 0) {
    statements.push(insertStatement(
      db,
      "qassist_conversations",
      ["id", "title"],
      [1, "QAssist"],
      gateToken
    ));
    for (const message of messageInputs) {
      if (!message || !["user", "assistant"].includes(message.type)) {
        throw new HttpError(400, "A QAssist message has an invalid type.");
      }
      statements.push(insertStatement(
        db,
        "qassist_messages",
        ["conversation_id", "role", "text"],
        [1, message.type, requiredText(message.text, "QAssist message", { max: 20000 })],
        gateToken
      ));
    }
  }

  return statements;
}

async function importWorkspace(db, input) {
  const initialized = await first(db, "SELECT value FROM workspace_meta WHERE key = 'initial_import_complete'");
  const count = await first(db, `
    SELECT (
      (SELECT COUNT(*) FROM projects) +
      (SELECT COUNT(*) FROM tasks) +
      (SELECT COUNT(*) FROM notes) +
      (SELECT COUNT(*) FROM areas) +
      (SELECT COUNT(*) FROM resources) +
      (SELECT COUNT(*) FROM qassist_messages)
    ) AS record_count
  `);
  if (initialized || count.record_count !== 0) {
    return { imported: false, reason: "database_not_empty" };
  }

  const token = crypto.randomUUID();
  const statements = [
    statement(db, `
      INSERT INTO workspace_meta (key, value)
      SELECT 'initial_import_lock', ?
      WHERE NOT EXISTS (
        SELECT 1 FROM workspace_meta
        WHERE key IN ('initial_import_complete', 'initial_import_lock')
      )
      AND (
        (SELECT COUNT(*) FROM projects) +
        (SELECT COUNT(*) FROM tasks) +
        (SELECT COUNT(*) FROM notes) +
        (SELECT COUNT(*) FROM areas) +
        (SELECT COUNT(*) FROM resources) +
        (SELECT COUNT(*) FROM qassist_messages)
      ) = 0
      ON CONFLICT(key) DO NOTHING
    `, [token]),
    ...await buildImportStatements(db, input, { gateToken: token }),
    statement(db, `
      INSERT INTO workspace_meta (key, value)
      SELECT 'initial_import_complete', 'true'
      WHERE EXISTS (
        SELECT 1 FROM workspace_meta
        WHERE key = 'initial_import_lock' AND value = ?
      )
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `, [token]),
    statement(db, "DELETE FROM workspace_meta WHERE key = 'initial_import_lock' AND value = ?", [token]),
  ];

  const results = await db.batch(statements);
  if (Number(results[0].meta.changes) === 0) {
    return { imported: false, reason: "database_not_empty" };
  }
  return { imported: true };
}

async function projectById(db, id) {
  return first(db, "SELECT id, name, category, priority, status FROM projects WHERE id = ?", id);
}

async function taskById(db, id) {
  const task = await first(db, `
    SELECT tasks.id, tasks.title, projects.name AS project,
           projects.id AS projectId, tasks.completed
    FROM tasks
    JOIN projects ON projects.id = tasks.project_id
    WHERE tasks.id = ?
  `, id);
  return task ? { ...task, completed: Boolean(task.completed) } : undefined;
}

async function saveChatMessage(db, role, text) {
  await db.batch([
    statement(db,
      "INSERT INTO qassist_conversations (id, title) VALUES (1, 'QAssist') ON CONFLICT(id) DO NOTHING"),
    statement(db,
      "INSERT INTO qassist_messages (conversation_id, role, text) VALUES (1, ?, ?)", [role, text]),
    statement(db, `
      UPDATE qassist_conversations
      SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = 1
    `),
    statement(db, `
      INSERT INTO workspace_meta (key, value)
      VALUES ('initial_import_complete', 'true')
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `),
  ]);
}

function createGeminiResponder(apiKey, fetchImpl = fetch) {
  if (!apiKey) {
    return async () => {
      throw new HttpError(503, "QAssist is not configured. Set GEMINI_API_KEY as a Cloudflare secret.");
    };
  }

  return async (message) => {
    const prompt = `You are QAssist, a friendly learning assistant inside ResearchFlow.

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
- Keep answers easy to understand.`;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetchImpl(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          }
        );
        if (!response.ok) {
          const error = new Error(`Gemini request failed (${response.status}).`);
          error.status = response.status;
          throw error;
        }
        const payload = await response.json();
        return payload.candidates?.[0]?.content?.parts
          ?.map((part) => part.text || "")
          .join("");
      } catch (error) {
        const retryable = [429, 500, 502, 503, 504].includes(error.status);
        if (!retryable && !(error instanceof TypeError)) throw error;
        if (attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
      }
    }
    throw new Error("QAssist could not complete the request.");
  };
}

async function readBody(request) {
  try {
    return await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new HttpError(400, "Request body must be valid JSON.");
    }
    throw error;
  }
}

async function handleApiRequest(request, env, options = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const db = env.DB;

  if (!db) throw new Error("D1 database binding DB is not configured.");
  if (method === "OPTIONS") return noContent();

  if (path === "/api/health" && method === "GET") {
    await first(db, "SELECT 1");
    return jsonResponse({ status: "ok", database: "connected" });
  }
  if (path === "/api/workspace" && method === "GET") {
    return jsonResponse(await getWorkspace(db));
  }
  if (path === "/api/workspace/import" && method === "POST") {
    return jsonResponse(await importWorkspace(db, (await readBody(request)) || {}));
  }
  if (path === "/api/workspace/reset" && method === "POST") {
    const payload = (await readBody(request)) || {};
    const resetData = {
      projects: payload.projects,
      tasks: payload.tasks,
      notes: payload.notes,
      areas: payload.areas,
      resources: payload.resources,
      messages: [],
      settings: { profile: "User", theme: "dark" },
    };
    const statements = await buildImportStatements(db, resetData, { forceReset: true });
    await db.batch([
      statement(db, "DELETE FROM qassist_conversations"),
      statement(db, "DELETE FROM qassist_messages"),
      statement(db, "DELETE FROM tasks"),
      statement(db, "DELETE FROM notes"),
      statement(db, "DELETE FROM projects"),
      statement(db, "DELETE FROM areas"),
      statement(db, "DELETE FROM resources"),
      statement(db, "DELETE FROM user_settings"),
      ...statements,
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    return jsonResponse(await getWorkspace(db));
  }

  if (path === "/api/projects" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).projects);
  }
  if (path === "/api/projects" && method === "POST") {
    const project = validateProject((await readBody(request)) || {});
    const results = await db.batch([
      statement(db, `
        INSERT INTO projects (name, category, priority, status)
        VALUES (?, ?, ?, 'Not Started')
      `, [project.name, project.category, project.priority]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    return jsonResponse(await projectById(db, Number(results[0].meta.last_row_id)), 201);
  }

  let match = path.match(/^\/api\/projects\/([^/]+)$/);
  if (match && method === "PUT") {
    const id = recordId(match[1]);
    if (!await projectById(db, id)) throw new HttpError(404, "Project not found.");
    const project = validateProject((await readBody(request)) || {});
    const results = await db.batch([
      statement(db, `
        UPDATE projects
        SET name = ?, category = ?, priority = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `, [project.name, project.category, project.priority, id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Project not found.");
    return jsonResponse(await projectById(db, id));
  }
  if (match && method === "DELETE") {
    const id = recordId(match[1]);
    const results = await db.batch([
      statement(db, "DELETE FROM projects WHERE id = ?", [id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Project not found.");
    return noContent();
  }

  if (path === "/api/tasks" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).tasks);
  }
  if (path === "/api/tasks" && method === "POST") {
    const input = (await readBody(request)) || {};
    const projects = await all(db, "SELECT id, name FROM projects ORDER BY id");
    const task = validateTask(input, projects);
    const results = await db.batch([
      statement(db,
        "INSERT INTO tasks (title, project_id, completed) VALUES (?, ?, ?)",
        [task.title, task.projectId, task.completed]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    return jsonResponse(await taskById(db, Number(results[0].meta.last_row_id)), 201);
  }

  match = path.match(/^\/api\/tasks\/([^/]+)$/);
  if (match && method === "PUT") {
    const id = recordId(match[1]);
    const current = await taskById(db, id);
    if (!current) throw new HttpError(404, "Task not found.");
    const input = (await readBody(request)) || {};
    const projects = await all(db, "SELECT id, name FROM projects ORDER BY id");
    const task = validateTask({
      title: input.title ?? current.title,
      projectId: input.projectId ?? current.projectId,
      completed: input.completed ?? current.completed,
    }, projects);
    const results = await db.batch([
      statement(db, `
        UPDATE tasks
        SET title = ?, project_id = ?, completed = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `, [task.title, task.projectId, task.completed, id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Task not found.");
    return jsonResponse(await taskById(db, id));
  }
  if (match && method === "DELETE") {
    const id = recordId(match[1]);
    const results = await db.batch([
      statement(db, "DELETE FROM tasks WHERE id = ?", [id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Task not found.");
    return noContent();
  }

  if (path === "/api/notes" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).notes);
  }
  if (path === "/api/notes" && method === "POST") {
    const note = validateNote((await readBody(request)) || {});
    const results = await db.batch([
      statement(db, `
        INSERT INTO notes (title, category, date, color, content)
        VALUES (?, ?, ?, ?, ?)
      `, [note.title, note.category, note.date, note.color, note.content]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    const saved = await first(db,
      "SELECT id, title, category, date, color, content FROM notes WHERE id = ?",
      Number(results[0].meta.last_row_id));
    return jsonResponse(saved, 201);
  }

  match = path.match(/^\/api\/notes\/([^/]+)$/);
  if (match && method === "PUT") {
    const id = recordId(match[1]);
    const current = await first(db, "SELECT * FROM notes WHERE id = ?", id);
    if (!current) throw new HttpError(404, "Note not found.");
    const input = (await readBody(request)) || {};
    const note = validateNote({
      title: input.title ?? current.title,
      category: input.category ?? current.category,
      date: input.date ?? current.date,
      color: input.color ?? current.color,
      content: input.content ?? current.content,
    });
    const results = await db.batch([
      statement(db, `
        UPDATE notes
        SET title = ?, category = ?, date = ?, color = ?, content = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `, [note.title, note.category, note.date, note.color, note.content, id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Note not found.");
    return jsonResponse(await first(db,
      "SELECT id, title, category, date, color, content FROM notes WHERE id = ?", id));
  }
  if (match && method === "DELETE") {
    const id = recordId(match[1]);
    const results = await db.batch([
      statement(db, "DELETE FROM notes WHERE id = ?", [id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Note not found.");
    return noContent();
  }

  if (path === "/api/areas" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).areas);
  }
  if (path === "/api/areas" && method === "POST") {
    const area = validateArea((await readBody(request)) || {});
    const results = await db.batch([
      statement(db, "INSERT INTO areas (name, description, category) VALUES (?, ?, ?)",
        [area.name, area.description, area.category]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    const saved = await first(db,
      "SELECT id, name, description, category FROM areas WHERE id = ?",
      Number(results[0].meta.last_row_id));
    return jsonResponse(saved, 201);
  }

  match = path.match(/^\/api\/areas\/([^/]+)$/);
  if (match && method === "PUT") {
    const id = recordId(match[1]);
    const current = await first(db, "SELECT * FROM areas WHERE id = ?", id);
    if (!current) throw new HttpError(404, "Area not found.");
    const input = (await readBody(request)) || {};
    const area = validateArea({
      name: input.name ?? current.name,
      description: input.description ?? current.description,
      category: input.category ?? current.category,
    });
    const results = await db.batch([
      statement(db, `
        UPDATE areas
        SET name = ?, description = ?, category = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `, [area.name, area.description, area.category, id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Area not found.");
    return jsonResponse({ id, ...area });
  }
  if (match && method === "DELETE") {
    const id = recordId(match[1]);
    const results = await db.batch([
      statement(db, "DELETE FROM areas WHERE id = ?", [id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Area not found.");
    return noContent();
  }

  if (path === "/api/resources" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).resources);
  }
  if (path === "/api/resources" && method === "POST") {
    const resource = validateResource((await readBody(request)) || {});
    const results = await db.batch([
      statement(db, "INSERT INTO resources (title, url, category) VALUES (?, ?, ?)",
        [resource.title, resource.url, resource.category]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    const saved = await first(db,
      "SELECT id, title, url, category FROM resources WHERE id = ?",
      Number(results[0].meta.last_row_id));
    return jsonResponse(saved, 201);
  }

  match = path.match(/^\/api\/resources\/([^/]+)$/);
  if (match && method === "PUT") {
    const id = recordId(match[1]);
    const current = await first(db, "SELECT * FROM resources WHERE id = ?", id);
    if (!current) throw new HttpError(404, "Resource not found.");
    const input = (await readBody(request)) || {};
    const resource = validateResource({
      title: input.title ?? current.title,
      url: input.url ?? current.url,
      category: input.category ?? current.category,
    });
    const results = await db.batch([
      statement(db, `
        UPDATE resources
        SET title = ?, url = ?, category = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ?
      `, [resource.title, resource.url, resource.category, id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Resource not found.");
    return jsonResponse({ id, ...resource });
  }
  if (match && method === "DELETE") {
    const id = recordId(match[1]);
    const results = await db.batch([
      statement(db, "DELETE FROM resources WHERE id = ?", [id]),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    if (Number(results[0].meta.changes) === 0) throw new HttpError(404, "Resource not found.");
    return noContent();
  }

  if (path === "/api/settings" && method === "GET") {
    return jsonResponse(await first(db, "SELECT profile, theme FROM user_settings WHERE id = 1") ||
      { profile: "User", theme: "dark" });
  }
  if (path === "/api/settings" && method === "PUT") {
    return jsonResponse(await saveSettings(db, (await readBody(request)) || {}));
  }

  if (path === "/api/messages" && method === "GET") {
    return jsonResponse((await getWorkspace(db)).messages);
  }
  if (path === "/api/messages" && method === "DELETE") {
    await db.batch([
      statement(db, "DELETE FROM qassist_conversations"),
      statement(db, `
        INSERT INTO workspace_meta (key, value)
        VALUES ('initial_import_complete', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `),
    ]);
    return noContent();
  }

  if (path === "/api/chat" && method === "POST") {
    const body = (await readBody(request)) || {};
    const message = requiredText(body.message, "Message", { max: 20000 });
    await saveChatMessage(db, "user", message);

    const generateAIResponse = options.generateAIResponse ||
      createGeminiResponder(env.GEMINI_API_KEY, options.fetchImpl);
    try {
      const reply = await generateAIResponse(message);
      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("QAssist returned an empty response.");
      }
      await saveChatMessage(db, "assistant", reply.trim());
      return jsonResponse({ reply: reply.trim() });
    } catch (error) {
      const publicMessage = error.status === 503
        ? error.message
        : "QAssist is temporarily unavailable. Please try again shortly.";
      await saveChatMessage(db, "assistant", publicMessage);
      if (error.status !== 503) console.error("Gemini API Error:", error.message);
      return jsonResponse({ error: publicMessage }, 503);
    }
  }

  return jsonResponse({ error: "API endpoint not found." }, 404);
}

export async function handleRequest(request, env, options = {}) {
  const path = new URL(request.url).pathname;
  if (path === "/api" || path.startsWith("/api/")) {
    try {
      return await handleApiRequest(request, env, options);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse({ error: error.message }, error.status);
      }
      if (error instanceof SyntaxError) {
        return jsonResponse({ error: "Request body must be valid JSON." }, 400);
      }
      console.error("Request failed:", error.message);
      return jsonResponse({ error: "An unexpected server error occurred." }, 500);
    }
  }

  if (env.ASSETS) return env.ASSETS.fetch(request);
  return new Response("Not found", { status: 404 });
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
