import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { handleRequest } from "./index.js";

const schema = fs.readFileSync(new URL("../migrations/0001_initial_schema.sql", import.meta.url), "utf8");

function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(schema);

  function prepare(sql, params = []) {
    return {
      bind(...values) {
        return prepare(sql, values);
      },
      async first() {
        return sqlite.prepare(sql).get(...params) || null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...params) };
      },
      async run() {
        const result = sqlite.prepare(sql).run(...params);
        return {
          meta: {
            changes: Number(result.changes),
            last_row_id: Number(result.lastInsertRowid),
          },
        };
      },
    };
  }

  return {
    prepare,
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const item of statements) results.push(await item.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    close() {
      sqlite.close();
    },
  };
}

function client(db, options = {}) {
  return {
    async request(path, { method = "GET", body } = {}) {
      const request = new Request(`https://researchflow.test/api${path}`, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const response = await handleRequest(request, { DB: db }, options);
      return {
        response,
        data: response.status === 204 ? null : await response.json(),
      };
    },
  };
}

test("Cloudflare API handles workspace CRUD and QAssist without changing the route contract", async (t) => {
  const db = createD1();
  t.after(() => db.close());
  const api = client(db, { generateAIResponse: async (message) => `Reply: ${message}` });

  assert.deepEqual((await api.request("/health")).data, {
    status: "ok",
    database: "connected",
  });

  const projectResponse = await api.request("/projects", {
    method: "POST",
    body: { name: "Cloud project", category: "Testing", priority: "High" },
  });
  assert.equal(projectResponse.response.status, 201);
  const project = projectResponse.data;

  const taskResponse = await api.request("/tasks", {
    method: "POST",
    body: { title: "Linked task", projectId: project.id },
  });
  assert.equal(taskResponse.response.status, 201);
  assert.equal(taskResponse.data.project, "Cloud project");

  const renamed = await api.request(`/projects/${project.id}`, {
    method: "PUT",
    body: { name: "Renamed cloud project", category: "Testing", priority: "Medium" },
  });
  assert.equal(renamed.data.name, "Renamed cloud project");
  const updatedTask = await api.request(`/tasks/${taskResponse.data.id}`, {
    method: "PUT",
    body: { completed: true },
  });
  assert.equal(updatedTask.data.completed, true);

  const note = await api.request("/notes", {
    method: "POST",
    body: { title: "Cloud note" },
  });
  assert.equal(note.response.status, 201);
  assert.equal((await api.request(`/notes/${note.data.id}`, {
    method: "PUT",
    body: { title: "Updated note" },
  })).data.title, "Updated note");

  const area = await api.request("/areas", {
    method: "POST",
    body: { name: "Cloud area" },
  });
  assert.equal(area.response.status, 201);
  assert.equal((await api.request(`/areas/${area.data.id}`, { method: "DELETE" })).response.status, 204);

  const invalidResource = await api.request("/resources", {
    method: "POST",
    body: { title: "Unsafe URL", url: "javascript:alert(1)" },
  });
  assert.equal(invalidResource.response.status, 400);
  const resource = await api.request("/resources", {
    method: "POST",
    body: { title: "Documentation", url: "https://example.com" },
  });
  assert.equal(resource.response.status, 201);

  assert.deepEqual((await api.request("/settings")).data, { profile: "User", theme: "dark" });
  assert.deepEqual((await api.request("/settings", {
    method: "PUT",
    body: { profile: "Researcher", theme: "light" },
  })).data, { profile: "Researcher", theme: "light" });

  const chat = await api.request("/chat", {
    method: "POST",
    body: { message: "Explain D1" },
  });
  assert.deepEqual(chat.data, { reply: "Reply: Explain D1" });
  assert.deepEqual((await api.request("/messages")).data.map((message) => message.type), [
    "user",
    "assistant",
  ]);
  assert.equal((await api.request("/messages", { method: "DELETE" })).response.status, 204);
  assert.deepEqual((await api.request("/messages")).data, []);
});

test("QAssist calls Gemini server-side with the configured secret", async (t) => {
  const db = createD1();
  t.after(() => db.close());
  let receivedKey;
  const response = await handleRequest(
    new Request("https://researchflow.test/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Question" }),
    }),
    { DB: db, GEMINI_API_KEY: "worker-secret" },
    {
      fetchImpl: async (url, options) => {
        assert.match(url, /generativelanguage\.googleapis\.com/);
        receivedKey = options.headers["x-goog-api-key"];
        return Response.json({
          candidates: [{ content: { parts: [{ text: "Gemini answer" }] } }],
        });
      },
    }
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data, { reply: "Gemini answer" });
  assert.equal(JSON.stringify(data).includes("worker-secret"), false);
  assert.equal(receivedKey, "worker-secret");
});

test("workspace imports retain IDs, relationships, and one-time semantics", async (t) => {
  const db = createD1();
  t.after(() => db.close());
  const api = client(db);

  const imported = await api.request("/workspace/import", {
    method: "POST",
    body: {
      projects: [{ id: 21, name: "Imported project", category: "Work", priority: "High" }],
      tasks: [{ id: 22, title: "Imported task", project: "Imported project", completed: false }],
      notes: [{ id: 23, title: "Imported note" }],
      areas: [],
      resources: [],
      messages: [{ type: "user", text: "Saved question" }],
      settings: { profile: "Saved profile", theme: "light" },
    },
  });
  assert.deepEqual(imported.data, { imported: true });

  const workspace = (await api.request("/workspace")).data;
  assert.equal(workspace.projects[0].id, 21);
  assert.equal(workspace.tasks[0].projectId, 21);
  assert.equal(workspace.tasks[0].project, "Imported project");
  assert.equal(workspace.settings.profile, "Saved profile");
  assert.equal(workspace.messages[0].text, "Saved question");

  assert.deepEqual((await api.request("/workspace/import", {
    method: "POST",
    body: {
      projects: [], tasks: [], notes: [], areas: [], resources: [], messages: [],
    },
  })).data, { imported: false, reason: "database_not_empty" });

  const failedReset = await api.request("/workspace/reset", {
    method: "POST",
    body: {
      projects: [],
      tasks: [{ title: "Orphan task", project: "Missing project" }],
      notes: [],
      areas: [],
      resources: [],
    },
  });
  assert.equal(failedReset.response.status, 400);
  assert.equal((await api.request("/projects")).data[0].name, "Imported project");

  const reset = await api.request("/workspace/reset", {
    method: "POST",
    body: {
      projects: [{ id: 1, name: "Reset project", category: "Work", priority: "Medium" }],
      tasks: [{ id: 1, title: "Reset task", project: "Reset project", completed: false }],
      notes: [],
      areas: [],
      resources: [],
    },
  });
  assert.equal(reset.data.projects[0].name, "Reset project");
  assert.equal(reset.data.tasks[0].project, "Reset project");
  assert.deepEqual(reset.data.messages, []);
});
