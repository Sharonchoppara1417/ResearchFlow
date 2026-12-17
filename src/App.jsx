const initialProjects = [
  {
    id: 1,
    name: "ResearchFlow",
    category: "Portfolio",
    priority: "High",
    status: "In Progress",
  },
  {
    id: 2,
    name: "React Learning",
    category: "Learning",
    priority: "Medium",
    status: "In Progress",
  },
];

const initialTasks = [
  { id: 1, title: "Build dashboard", project: "ResearchFlow", completed: true },
  { id: 2, title: "Add project management", project: "ResearchFlow", completed: false },
  { id: 3, title: "Practice React hooks", project: "React Learning", completed: false },
];


const initialAreas = [
    {
        id: 1,
        name: "Career",
        description: "Professional growth and career development",
        category: "Professional",
    },
    {
        id: 2,
        name: "Learning",
        description: "Technical skills and continuous learning",
        category: "Personal Development",
    },
    {
        id: 3,
        name: "Personal",
        description: "Personal goals and daily responsibilities",
        category: "Personal",
    },
    {
        id: 4,
        name: "Work",
        description: "Work responsibilities and assignments",
        category: "Professional",
    },
];
const initialResources = [
  {
    id: 1,
    title: "React Documentation",
    url: "https://react.dev/",
    category: "Documentation",
  },
  {
    id: 2,
    title: "JavaScript MDN",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript",
    category: "Learning",
  },
  {
    id: 3,
    title: "SAP Fiori Design Guidelines",
    url: "https://experience.sap.com/fiori-design/",
    category: "SAP Fiori",
  },
];

import { useState,useEffect,useRef } from "react";
import ReactMarkdown from "react-markdown";
import { apiRequest } from "./api";
import "./App.css";

const menuItems = [
  { icon: "⌂", label: "Home" },
  { icon: "▤", label: "Notes" },
  { icon: "♧", label: "Projects" },
  { icon: "▦", label: "Areas" },
  { icon: "☑", label: "Tasks" },
  { icon: "◷", label: "Resources" },
  
];

const workspaceStorageKeys = [
  "researchflow_notes",
  "researchflow_projects",
  "researchflow_tasks",
  "researchflow_areas",
  "researchflow_resources",
  "researchflow_messages",
  "researchflow_username",
  "researchflow_theme",
];

function readLegacyWorkspace() {
  const getArray = (key, fallback) => {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  };
  const profile = localStorage.getItem("researchflow_username") || "User";
  const theme = localStorage.getItem("researchflow_theme") || "dark";

  return {
    payload: {
      notes: getArray("researchflow_notes", []),
      projects: getArray("researchflow_projects", initialProjects),
      tasks: getArray("researchflow_tasks", initialTasks),
      areas: getArray("researchflow_areas", initialAreas),
      resources: getArray("researchflow_resources", initialResources),
      messages: getArray("researchflow_messages", []),
      settings: { profile, theme },
    },
  };
}

function clearLegacyWorkspace() {
  workspaceStorageKeys.forEach((key) => localStorage.removeItem(key));
}

function App() {
  const [activePage, setActivePage] = useState("Home");
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [toast, setToast] = useState({
  message: "",
  type: "success",
});
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });
  const confirmDialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const [displayName, setDisplayName] = useState(() => {
  return localStorage.getItem("researchflow_username") || "User";
});

const [theme, setTheme] = useState(() => {
  return localStorage.getItem("researchflow_theme") || "dark";
});

const [profileInput, setProfileInput] = useState(() => {
  return localStorage.getItem("researchflow_username") || "User";
});
  //const [notes, setNotes] = useState(initialNotes);
  const [notes, setNotes] = useState(() => {
    const savedNotes = localStorage.getItem("researchflow_notes");

    return savedNotes ? JSON.parse(savedNotes) : [];
});
  /*const [projects, setProjects] = useState(initialProjects);
const [tasks, setTasks] = useState(initialTasks);*/
const [projects, setProjects] = useState(() => {
    const savedProjects = localStorage.getItem("researchflow_projects");

    return savedProjects
        ? JSON.parse(savedProjects)
        : initialProjects;
});
const [tasks, setTasks] = useState(() => {
    const savedTasks = localStorage.getItem("researchflow_tasks");

    return savedTasks
        ? JSON.parse(savedTasks)
        : initialTasks;
});
const [projectName, setProjectName] = useState("");
const [projectCategory, setProjectCategory] = useState("Work");
const [projectPriority, setProjectPriority] = useState("Medium");
const [editingProjectId, setEditingProjectId] = useState(null);
const [isProjectFormOpen, setIsProjectFormOpen] = useState(false);
const [areaName, setAreaName] = useState("");
const [areaDescription, setAreaDescription] = useState("");
const [areaCategory, setAreaCategory] = useState("Professional");

const [editingAreaId, setEditingAreaId] = useState(null);
const [isEditingArea, setIsEditingArea] = useState(false);

const [resources, setResources] = useState(() => {
  const savedResources = localStorage.getItem("researchflow_resources");

  return savedResources
    ? JSON.parse(savedResources)
    : initialResources;
});

const [resourceTitle, setResourceTitle] = useState("");
const [resourceUrl, setResourceUrl] = useState("");
const [resourceCategory, setResourceCategory] = useState("Learning");

const [editingResourceId, setEditingResourceId] = useState(null);
const [searchResource, setSearchResource] = useState("");
const [filterResourceCategory, setFilterResourceCategory] = useState("All");

const [taskTitle, setTaskTitle] = useState("");
const [taskProject, setTaskProject] = useState(initialProjects[0]?.id || "");
const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
  const [captureType, setCaptureType] = useState("Web");
  const [captureValue, setCaptureValue] = useState("");
  const captureInputRef = useRef(null);
  const [chatInput, setChatInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [areas, setAreas] = useState(() => {
    const savedAreas = localStorage.getItem("researchflow_areas");
    return savedAreas ? JSON.parse(savedAreas) : initialAreas;
});
  const [messages, setMessages] = useState(() => {
    const savedMessages = localStorage.getItem("researchflow_messages");

    return savedMessages ? JSON.parse(savedMessages) : [];
});
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const mutationLockRef = useRef(false);

 // Automatically hide toast notifications
useEffect(() => {
  if (!toast.message) return;

  const timer = setTimeout(() => {
    setToast({
      message: "",
      type: "success",
    });
  }, 3000);

  return () => clearTimeout(timer);
}, [toast.message]);

useEffect(() => {
  let cancelled = false;

  async function loadWorkspace() {
    setIsLoadingWorkspace(true);
    setWorkspaceError("");

    try {
      let workspace = await apiRequest("/workspace");
      if (workspace.needsImport) {
        const legacy = readLegacyWorkspace();
        const migration = await apiRequest("/workspace/import", {
          method: "POST",
          body: legacy.payload,
        });

        if (migration.imported) {
          clearLegacyWorkspace();
        }
        workspace = await apiRequest("/workspace");
      } else {
        const hasLegacyData = workspaceStorageKeys.some(
          (key) => localStorage.getItem(key) !== null
        );
        if (hasLegacyData) {
          showToast(
            "The database already contains data. Existing browser data was left untouched.",
            "info"
          );
        }
      }

      if (cancelled) return;
      setProjects(workspace.projects);
      setTasks(workspace.tasks);
      setNotes(workspace.notes);
      setAreas(workspace.areas);
      setResources(workspace.resources);
      setMessages(workspace.messages);
      setDisplayName(workspace.settings.profile);
      setProfileInput(workspace.settings.profile);
      setTheme(workspace.settings.theme);
      setTaskProject(workspace.projects[0]?.id || "");
    } catch (error) {
      if (cancelled) return;
      setWorkspaceError(error.message);
      showToast(`Unable to load saved workspace: ${error.message}`, "error");
    } finally {
      if (!cancelled) setIsLoadingWorkspace(false);
    }
  }

  loadWorkspace();
  return () => {
    cancelled = true;
  };
}, [workspaceRetry]);

useEffect(() => {
  if (!confirmDialog.isOpen) return undefined;

  const dialog = confirmDialogRef.current;
  previousFocusRef.current = document.activeElement;
  dialog?.querySelector("[data-dialog-initial-focus]")?.focus();

  function handleDialogKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeConfirmDialog();
      return;
    }

    if (event.key !== "Tab" || !dialog) return;

    const focusableElements = dialog.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    if (!firstElement) {
      event.preventDefault();
      dialog.focus();
    } else if (
      event.shiftKey &&
      (document.activeElement === firstElement || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      lastElement.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === lastElement || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      firstElement.focus();
    }
  }

  document.addEventListener("keydown", handleDialogKeyDown);

  return () => {
    document.removeEventListener("keydown", handleDialogKeyDown);
    if (previousFocusRef.current?.isConnected) {
      previousFocusRef.current.focus();
    }
  };
}, [confirmDialog.isOpen]);


function validateText(value, fieldName, minLength = 2) {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    setFormErrors((prev) => ({
      ...prev,
      [fieldName]: `${fieldName} is required.`,
    }));
    return false;
  }

  if (trimmedValue.length < minLength) {
    setFormErrors((prev) => ({
      ...prev,
      [fieldName]: `${fieldName} must contain at least ${minLength} characters.`,
    }));
    return false;
  }

  setFormErrors((prev) => ({
    ...prev,
    [fieldName]: "",
  }));

  return true;
}

function clearFormError(fieldName) {
  setFormErrors((prev) => ({
    ...prev,
    [fieldName]: "",
  }));
}
function showToast(message, type = "success") {
  setToast({
    message,
    type,
  });
}

async function runMutation(action) {
  if (mutationLockRef.current) return false;
  if (isLoadingWorkspace) {
    showToast("The workspace is still loading. Please try again.", "info");
    return false;
  }
  if (workspaceError) {
    showToast("The backend is unavailable. Reconnect before changing saved data.", "error");
    return false;
  }

  mutationLockRef.current = true;
  setIsSaving(true);
  try {
    await action();
    return true;
  } catch (error) {
    showToast(error.message, "error");
    return false;
  } finally {
    mutationLockRef.current = false;
    setIsSaving(false);
  }
}

function openConfirmDialog(title, message, onConfirm) {
  setConfirmDialog({
    isOpen: true,
    title,
    message,
    onConfirm,
  });
}

function closeConfirmDialog() {
  setConfirmDialog((prev) => ({
    ...prev,
    isOpen: false,
    onConfirm: null,
  }));
}


async function addProject(event) {
  event.preventDefault();

  const isEditing = editingProjectId !== null;

  /*if (!projectName.trim()) return;*/
  if (!validateText(projectName, "Project name")) return;
  const projectData = {
    name: projectName.trim(),
    category: projectCategory,
    priority: projectPriority,
  };
  const projectId = editingProjectId;

  await runMutation(async () => {
    const savedProject = projectId === null
      ? await apiRequest("/projects", { method: "POST", body: projectData })
      : await apiRequest(`/projects/${projectId}`, { method: "PUT", body: projectData });

    if (projectId === null) {
      setProjects((prevProjects) => [...prevProjects, savedProject]);
      if (!taskProject) setTaskProject(savedProject.id);
    } else {
      setProjects((prevProjects) =>
        prevProjects.map((project) => project.id === projectId ? savedProject : project)
      );
      setTasks((prevTasks) =>
        prevTasks.map((task) => task.projectId === projectId
          ? { ...task, project: savedProject.name }
          : task
        )
      );
    }

    resetProjectForm();
    showToast(isEditing ? "Project updated successfully!" : "Project added successfully!");
  });
}


function startEditProject(project) {
  setProjectName(project.name);
  setProjectCategory(project.category);
  setProjectPriority(project.priority);
  setEditingProjectId(project.id);
}

function deleteProject(projectId) {
  openConfirmDialog(
    "Delete project",
    "Are you sure you want to delete this project?",
    () => {
      void runMutation(async () => {
        await apiRequest(`/projects/${projectId}`, { method: "DELETE" });
        setProjects((prevProjects) =>
          prevProjects.filter((project) => project.id !== projectId)
        );
        setTasks((prevTasks) =>
          prevTasks.filter((task) => task.projectId !== projectId)
        );

        if (editingProjectId === projectId) resetProjectForm();
        if (Number(taskProject) === projectId) {
          setTaskProject(projects.find((project) => project.id !== projectId)?.id || "");
        }
        showToast("Project deleted successfully!", "success");
      });
    }
  );
}

function resetProjectForm() {
  setProjectName("");
  setProjectCategory("Work");
  setProjectPriority("Medium");
  setEditingProjectId(null);
}


async function addArea(event) {
  event.preventDefault();


  const isEditing = isEditingArea;
  /*if (!areaName.trim()) return;*/
  if (!validateText(areaName, "Area name")) return;

  const areaData = {
    name: areaName.trim(),
    description: areaDescription.trim(),
    category: areaCategory,
  };
  const areaId = editingAreaId;

  await runMutation(async () => {
    const savedArea = areaId === null
      ? await apiRequest("/areas", { method: "POST", body: areaData })
      : await apiRequest(`/areas/${areaId}`, { method: "PUT", body: areaData });
    setAreas((prevAreas) => areaId === null
      ? [...prevAreas, savedArea]
      : prevAreas.map((area) => area.id === areaId ? savedArea : area)
    );
    setAreaName("");
    setAreaDescription("");
    setAreaCategory("Professional");
    setEditingAreaId(null);
    setIsEditingArea(false);
    showToast(isEditing ? "Area updated successfully!" : "Area added successfully!");
  });
}
function startEditArea(area) {
  setAreaName(area.name);
  setAreaDescription(area.description);
  setAreaCategory(area.category);

  setEditingAreaId(area.id);
  setIsEditingArea(true);
}
function deleteArea(areaId) {
  openConfirmDialog(
    "Delete area",
    "Are you sure you want to delete this area? This action cannot be undone.",
    () => {
      void runMutation(async () => {
        await apiRequest(`/areas/${areaId}`, { method: "DELETE" });
        setAreas((prevAreas) => prevAreas.filter((area) => area.id !== areaId));
        if (editingAreaId === areaId) {
          setAreaName("");
          setAreaDescription("");
          setAreaCategory("Professional");
          setEditingAreaId(null);
          setIsEditingArea(false);
        }
        showToast("Area deleted successfully!", "success");
      });
    }
  );
}

async function saveResource(event) {
  event.preventDefault();

  const isEditing = editingResourceId !== null;

  /*if (!resourceTitle.trim() || !resourceUrl.trim()) return;*/
  if (!validateText(resourceTitle, "Resource title")) return;

try {
  const parsedUrl = new URL(resourceUrl.trim());

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("Invalid URL");
  }
} catch {
  setFormErrors((prev) => ({
    ...prev,
    "Resource URL": "Enter a valid URL starting with https:// or http://.",
  }));
  return;
}
clearFormError("Resource URL");

  const resourceData = {
    title: resourceTitle.trim(),
    url: resourceUrl.trim(),
    category: resourceCategory,
  };
  const resourceId = editingResourceId;

  await runMutation(async () => {
    const savedResource = resourceId === null
      ? await apiRequest("/resources", { method: "POST", body: resourceData })
      : await apiRequest(`/resources/${resourceId}`, { method: "PUT", body: resourceData });
    setResources((prevResources) => resourceId === null
      ? [...prevResources, savedResource]
      : prevResources.map((resource) => resource.id === resourceId ? savedResource : resource)
    );
    resetResourceForm();
    showToast(isEditing ? "Resource updated successfully!" : "Resource added successfully!");
  });
}

function startEditResource(resource) {
  setResourceTitle(resource.title);
  setResourceUrl(resource.url);
  setResourceCategory(resource.category);
  setEditingResourceId(resource.id);
}

function deleteResource(resourceId) {
  openConfirmDialog(
    "Delete resource",
    "Are you sure you want to delete this resource?",
    () => {
      void runMutation(async () => {
        await apiRequest(`/resources/${resourceId}`, { method: "DELETE" });
        setResources((prevResources) =>
          prevResources.filter((resource) => resource.id !== resourceId)
        );
        if (editingResourceId === resourceId) resetResourceForm();
        showToast("Resource deleted successfully!", "success");
      });
    }
  );
}

function resetResourceForm() {
  setResourceTitle("");
  setResourceUrl("");
  setResourceCategory("Learning");
  setEditingResourceId(null);
}


async function saveProfile(event) {
  event.preventDefault();

  const name = profileInput.trim();

  /*if (!name) return;*/
  if (!validateText(name, "Profile name")) return;

  await runMutation(async () => {
    const settings = await apiRequest("/settings", {
      method: "PUT",
      body: { profile: name },
    });
    setDisplayName(settings.profile);
    setProfileInput(settings.profile);
    showToast("Profile updated successfully!", "success");
  });
}

async function changeTheme(newTheme) {
  await runMutation(async () => {
    const settings = await apiRequest("/settings", {
      method: "PUT",
      body: { theme: newTheme },
    });
    setTheme(settings.theme);
  });
}

function exportWorkspace() {
  const workspaceData = {
    profile: displayName,
    theme: theme,
    notes,
    projects,
    tasks,
    areas,
    resources,
    messages,
    exportedAt: new Date().toISOString(),
  };

  const file = new Blob(
    [JSON.stringify(workspaceData, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");

  link.href = url;
  link.download = "researchflow-backup.json";
  link.click();

  URL.revokeObjectURL(url);
   showToast("Workspace exported successfully!", "success");
}

function resetWorkspace() {
  openConfirmDialog(
    "Reset workspace",
    "Are you sure? This will permanently delete all your saved ResearchFlow data.",
    () => {
      void runMutation(async () => {
        const workspace = await apiRequest("/workspace/reset", {
          method: "POST",
          body: {
            projects: initialProjects,
            tasks: initialTasks,
            notes: [],
            areas: initialAreas,
            resources: initialResources,
          },
        });

        setNotes(workspace.notes);
        setProjects(workspace.projects);
        setTasks(workspace.tasks);
        setAreas(workspace.areas);
        setResources(workspace.resources);
        setMessages(workspace.messages);
        setDisplayName(workspace.settings.profile);
        setProfileInput(workspace.settings.profile);
        setTheme(workspace.settings.theme);
        setTaskProject(workspace.projects[0]?.id || "");

        setProjectName("");
        setAreaName("");
        setAreaDescription("");
        setResourceTitle("");
        setResourceUrl("");
        setTaskTitle("");
        setChatInput("");
        setCaptureValue("");
        setEditingProjectId(null);
        setEditingAreaId(null);
        setIsEditingArea(false);
        setEditingResourceId(null);
        setFormErrors({});
        clearLegacyWorkspace();
        showToast("ResearchFlow workspace has been reset!", "success");
      });
    }
  );
}
async function addTask(event) {
  event.preventDefault();

 /* if (!taskTitle.trim()) return;*/
  if (!validateText(taskTitle, "Task title")) return;

  if (projects.length === 0) {
    setFormErrors((prev) => ({
      ...prev,
      "Task project": "Create a project before adding a task.",
    }));
    return;
  }

  const taskData = {
    title: taskTitle.trim(),
    projectId: Number(taskProject),
    completed: false,
  };

  await runMutation(async () => {
    const savedTask = await apiRequest("/tasks", { method: "POST", body: taskData });
    setTasks((prevTasks) => [...prevTasks, savedTask]);
    setTaskTitle("");
    clearFormError("Task title");
    clearFormError("Task project");
  });
}

function toggleTask(taskId) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return;

  void runMutation(async () => {
    const savedTask = await apiRequest(`/tasks/${taskId}`, {
      method: "PUT",
      body: { completed: !task.completed },
    });
    setTasks((prevTasks) =>
      prevTasks.map((item) => item.id === taskId ? savedTask : item)
    );
  });
}

async function saveCapture() {
  if (!validateText(captureValue, "Capture input")) return;

  const note = {
    title: captureValue.trim(),
    category: captureType === "Web" ? "Resources" : "Personal",
    date: "Today",
    color: "blue",
  };

  await runMutation(async () => {
    const savedNote = await apiRequest("/notes", { method: "POST", body: note });
    setNotes((prevNotes) => [savedNote, ...prevNotes]);
    setCaptureValue("");
    clearFormError("Capture input");
    showToast("Saved to your ResearchFlow workspace!", "success");
  });
}

function openNoteCapture() {
  setCaptureType("Note");
  captureInputRef.current?.focus();
}
 
async function sendMessage() {
    const question = chatInput.trim();

    if (!question || isLoading) return;
    if (isLoadingWorkspace || workspaceError) {
        showToast(
            workspaceError || "The workspace is still loading. Please try again.",
            "error"
        );
        return;
    }

    // Display user's question
    setMessages((prev) => [
        ...prev,
        { type: "user", text: question }
    ]);

    setChatInput("");
    setIsLoading(true);

    try {
        // Send question to our Node.js backend
        const data = await apiRequest("/chat", {
            method: "POST",
            body: { message: question },
        });

        // Display Gemini's answer
        setMessages((prev) => [
            ...prev,
            {
                type: "assistant",
                text: data.reply
            }
        ]);
} catch (error) {
    console.error("Chat Error:", error);
    showToast(error.message, "error");

    setMessages((prev) => [
        ...prev,
        {
            type: "assistant",
            text: error.message === "Failed to fetch"
                ? "Unable to connect to the ResearchFlow server. Please check whether the backend is running."
                : error.message || "Sorry, something went wrong. Please try again."
        }
    ]);
}
   

    finally {
        setIsLoading(false);
    }
}


  


  const stats = [
    {
        icon: "▤",
        label: "Notes",
        value: notes.length,
        detail: "notes",
        color: "blue"
    },
    {
        icon: "◷",
        label: "Projects",
        value: projects.length,
        detail: "active",
        color: "blue"
    },
    {
        icon: "▦",
        label: "Areas",
        value: areas.length,
        detail: "areas",
        color: "purple"
    },
    {
        icon: "▱",
        label: "Resources",
        value: resources.length,
        detail: "saved",
        color: "blue"
    },
];
const filteredResources = resources.filter((resource) => {
  const matchesSearch = resource.title
    .toLowerCase()
    .includes(searchResource.toLowerCase());

  const matchesCategory =
    filterResourceCategory === "All" ||
    resource.category === filterResourceCategory;

  return matchesSearch && matchesCategory;
});
  return (
  
      <div className={`app-shell ${theme}-theme`}>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        {toast.message && (
  <div
    className={`toast-message ${toast.type}`}
    role={toast.type === "error" ? "alert" : "status"}
    aria-atomic="true"
  >
    {toast.message}
  </div>
)}
        {confirmDialog.isOpen && (
          <div className="confirm-dialog-overlay" onClick={closeConfirmDialog}>
            <section
              className="confirm-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              aria-describedby="confirm-dialog-message"
              tabIndex="-1"
              ref={confirmDialogRef}
              onClick={(event) => event.stopPropagation()}
            >
              <h2 id="confirm-dialog-title">{confirmDialog.title}</h2>
              <p id="confirm-dialog-message">{confirmDialog.message}</p>
              <div className="confirm-dialog-actions">
                <button
                  type="button"
                  className="cancel-button"
                  data-dialog-initial-focus
                  onClick={closeConfirmDialog}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={isSaving}
                  onClick={() => {
                    confirmDialog.onConfirm?.();
                    closeConfirmDialog();
                  }}
                >
                  Confirm
                </button>
              </div>
            </section>
          </div>
        )}
      <aside className="sidebar" aria-label="Primary navigation" inert={confirmDialog.isOpen}>
        <div className="brand" aria-hidden="true">⌕</div>

        <button
          type="button"
          className="mobile-menu-toggle"
          aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={isMobileNavOpen}
          aria-controls="primary-navigation"
          onClick={() => setIsMobileNavOpen((isOpen) => !isOpen)}
        >
          <span aria-hidden="true">{isMobileNavOpen ? "×" : "☰"}</span>
          <span>Menu</span>
        </button>

        <nav
          id="primary-navigation"
          className={`navigation ${isMobileNavOpen ? "mobile-open" : ""}`}
          aria-label="Main"
        >
          {menuItems.map((item) => (
            <button
              type="button"
              key={item.label}
              className={`nav-button ${activePage === item.label ? "active" : ""}`}
              aria-current={activePage === item.label ? "page" : undefined}
              onClick={() => {
                setActivePage(item.label);
                setIsMobileNavOpen(false);
              }}
              title={item.label}
            >

                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              
            </button>
          ))}
        </nav>

        <button
  type="button"
  className={`settings-button ${activePage === "Settings" ? "active" : ""}`}
  title="Settings"
  aria-label="Settings"
  aria-current={activePage === "Settings" ? "page" : undefined}
  onClick={() => {
    setActivePage("Settings");
    setIsMobileNavOpen(false);
  }}
>
  <span aria-hidden="true">⚙</span>
</button>
      </aside>

      <main className="main-content" id="main-content" inert={confirmDialog.isOpen}>
        <header className="page-header">
          <div>
            <h1>{activePage}</h1>
            <p>Your knowledge. Your life. In one place.</p>
          </div>
          
          <div className="profile" title={displayName}>
  {displayName.charAt(0).toUpperCase()}
</div>
        </header>

        {isLoadingWorkspace && (
<p className="backend-status" role="status">Loading your saved workspace…</p>
        )}
        {isSaving && (
<p className="backend-status" role="status">Saving changes…</p>
        )}
        {workspaceError && (
<div className="backend-error" role="alert">
  <span>Backend unavailable: {workspaceError}</span>
  <button type="button" onClick={() => setWorkspaceRetry((retry) => retry + 1)}>
    Retry
  </button>
</div>
        )}

        {activePage === "Home" ? (
          <>
            <section className="stats-grid">
             {stats.map((stat) => (
    <div className="stat-card" key={stat.label}>
        <span className={`stat-icon ${stat.color}`}>
            {stat.icon}
        </span>
        <div>
            <p>{stat.label}</p>
            <h2>{stat.value}</h2>
            <small>{stat.detail}</small>
        </div>
        <span className="card-arrow">›</span>
    </div>
))}
            </section>

            <section className="middle-grid">
              <div className="panel recent-panel">
                <div className="panel-heading">
                  <h3>Recent</h3>
                  <button type="button" onClick={() => setActivePage("Notes")}>View all ›</button>
                </div>

                <div className="note-list" role="list" aria-label="Recent notes">
                  {notes.slice(0, 5).map((note, index) => (
                    <div className="note-row" role="listitem" key={`${note.title}-${index}`}>
                      <span className={`note-dot ${note.color}`}></span>
                      <span className="note-title">{note.title}</span>
                      <span className="note-category">{note.category}</span>
                      <span className="note-date">{note.date}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel graph-panel">
                <h3>Knowledge Graph</h3>
                <div className="graph">
                  <svg viewBox="0 0 340 220" role="img" aria-label="Knowledge graph connecting notes, projects, goals and resources">
                    <g className="graph-lines">
                      <line x1="170" y1="110" x2="170" y2="30" />
                      <line x1="170" y1="110" x2="65" y2="95" />
                      <line x1="170" y1="110" x2="275" y2="95" />
                      <line x1="170" y1="110" x2="80" y2="180" />
                      <line x1="170" y1="110" x2="260" y2="180" />
                      <line x1="170" y1="110" x2="170" y2="205" />
                      <line x1="170" y1="110" x2="120" y2="55" />
                      <line x1="170" y1="110" x2="225" y2="55" />
                    </g>
                    <circle className="graph-center" cx="170" cy="110" r="25" />
                    <text className="graph-center-text" x="170" y="117" textAnchor="middle">⌕</text>
                    <g className="graph-node">
                      <circle cx="170" cy="30" r="13" /><text x="190" y="35">Projects</text>
                      <circle cx="65" cy="95" r="13" /><text x="82" y="100">Notes</text>
                      <circle cx="275" cy="95" r="13" /><text x="294" y="100">Goals</text>
                      <circle cx="80" cy="180" r="13" /><text x="100" y="185">Resources</text>
                      <circle cx="260" cy="180" r="13" /><text x="280" y="185">People</text>
                      <circle cx="170" cy="205" r="13" /><text x="190" y="210">Areas</text>
                    </g>
                    <g className="graph-small-dots">
                      <circle cx="120" cy="55" r="4" />
                      <circle cx="225" cy="55" r="4" />
                      <circle cx="115" cy="150" r="4" />
                      <circle cx="225" cy="150" r="4" />
                    </g>
                  </svg>
                </div>
              </div>
            </section>

            <section className="panel life-panel">
              <h3>Life Overview</h3>
              <div className="life-grid">
                <div className="life-card">
                  <span className="green-text">Health</span>
                  <div className="health-content">
                    <div className="progress-ring"> </div>
                    <div><h2>7,243</h2><small>steps</small></div>
                  </div>
                  <div className="mini-bars">{[20, 35, 25, 45, 30, 55, 38, 65, 45, 70].map((height, i) => <i key={i} style={{ height: `${height}px` }} />)}</div>
                </div>

                <div className="life-card">
                  <span className="purple-text">Habits</span>
                  <h2>4</h2>
                  <small>complete</small>
                  <div className="habit-dots">{["M", "T", "W", "T", "F", "S", "S"].map((day, i) => <span key={i} className={i < 4 ? "done" : ""}>{day}</span>)}</div>
                </div>

                <div className="life-card">
                  <span className="yellow-text">Finance</span>
                  <h2>$2,892</h2>
                  <small>left to budget</small>
                  <div className="finance-line">〰〰〰〰</div>
                </div>

                <div className="life-card">
                  <span className="blue-text">Goals</span>
                  <h2>3</h2>
                  <small>on track</small>
                  <div className="goal-progress"><span /></div>
                </div>
              </div>
              <p className="demo-note">Illustrative sample data — not connected to personal accounts.</p>
            </section>
          </>
        
) : activePage === "Projects" ? (
  <section className="panel page-panel">
    <h2>My Projects</h2>
    <p>Create and organize your projects.</p>

    {projects.length === 0 && (
      <div className="project-empty-state">
        <h3>No projects yet</h3>
        <p>Create your first project to organize your work.</p>
        <button type="button" onClick={() => setIsProjectFormOpen(true)}>
          Create Project
        </button>
      </div>
    )}

    {(projects.length > 0 || isProjectFormOpen) && (
    <form className="workspace-form" onSubmit={addProject} aria-label="Project form">
     <label className="sr-only" htmlFor="project-name">Project name</label>
     <input
  id="project-name"
  type="text"
  value={projectName}
  aria-invalid={Boolean(formErrors["Project name"])}
  aria-describedby={formErrors["Project name"] ? "project-name-error" : undefined}
  onChange={(event) => {
    setProjectName(event.target.value);
    clearFormError("Project name");
  }}
  placeholder="Enter project name"

/>
      {formErrors["Project name"] && (
  <small id="project-name-error" className="form-error" role="alert">
    {formErrors["Project name"]}
  </small>
)}

      <label className="sr-only" htmlFor="project-category">Project category</label>
      <select
        id="project-category"
        value={projectCategory}
        onChange={(event) => setProjectCategory(event.target.value)}
      >
        <option>Work</option>
        <option>Learning</option>
        <option>Portfolio</option>
        <option>Personal</option>
      </select>

      <label className="sr-only" htmlFor="project-priority">Project priority</label>
      <select
        id="project-priority"
        value={projectPriority}
        onChange={(event) => setProjectPriority(event.target.value)}
      >
        <option>Low</option>
        <option>Medium</option>
        <option>High</option>
      </select>

      <button type="submit" disabled={isSaving || isLoadingWorkspace}>
        {editingProjectId !== null ? "Update Project" : "+ Add Project"}
      </button>

      {editingProjectId !== null && (
        <button type="button" onClick={resetProjectForm}>
          Cancel
        </button>
      )}
    </form>
    )}

    {projects.length > 0 && (
    <div className="workspace-list" role="list" aria-label="Projects">
      {projects.map((project) => (
        <div className="workspace-item" role="listitem" key={project.id}>
          <div>
            <h3>{project.name}</h3>
            <small>
              {project.category} · {project.priority} Priority
            </small>
          </div>

          <span className="status-label">{project.status}</span>

          <div className="action-buttons">
            <button
              type="button"
              aria-label={`Edit project ${project.name}`}
              onClick={() => startEditProject(project)}
            >
              Edit
            </button>

            <button
              type="button"
              aria-label={`Delete project ${project.name}`}
              onClick={() => deleteProject(project.id)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
    )}
  </section>

                 
        ) : activePage === "Tasks" ? (
          <section className="panel page-panel">
            <h2>My Tasks</h2>
            <p>Manage your tasks and track your progress.</p>

            {tasks.length === 0 && (
              <div className="task-empty-state">
                <h3>No tasks yet</h3>
                <p>Add your first task and start tracking your progress.</p>
                <button type="button" onClick={() => setIsTaskFormOpen(true)}>
                  Add Task
                </button>
              </div>
            )}

            {(tasks.length > 0 || isTaskFormOpen) && (
            <form className="workspace-form" onSubmit={addTask} aria-label="Task form">
              <label className="sr-only" htmlFor="task-title">Task title</label>
              <input
  id="task-title"
  type="text"
  value={taskTitle}
  aria-invalid={Boolean(formErrors["Task title"])}
  aria-describedby={formErrors["Task title"] ? "task-title-error" : undefined}
  onChange={(event) => {
    setTaskTitle(event.target.value);
    clearFormError("Task title");
  }}
  placeholder="Enter task name"
  
/>

{formErrors["Task title"] && (
  <small id="task-title-error" className="form-error" role="alert">
    {formErrors["Task title"]}
  </small>
)}

{formErrors["Task project"] && (
  <small id="task-project-error" className="form-error" role="alert">
    {formErrors["Task project"]}
  </small>
)}

              <label className="sr-only" htmlFor="task-project">Task project</label>
              <select
                id="task-project"
                value={taskProject}
                aria-invalid={Boolean(formErrors["Task project"])}
                aria-describedby={formErrors["Task project"] ? "task-project-error" : undefined}
                onChange={(event) => {
                  setTaskProject(event.target.value);
                  clearFormError("Task project");
                }}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>

              <button type="submit" disabled={isSaving || isLoadingWorkspace}>+ Add Task</button>
            </form>
            )}

            {tasks.length > 0 && (
            <div className="workspace-list" role="list" aria-label="Tasks">
              {tasks.map((task) => (
                <div className="workspace-item" role="listitem" key={task.id}>
                  <label className="task-label">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      disabled={isSaving || isLoadingWorkspace}
                      onChange={() => toggleTask(task.id)}
                    />
                    <span className={task.completed ? "completed-task" : ""}>
                      {task.title}
                    </span>
                  </label>
                  <small>{task.project}</small>
                </div>
              ))}
            </div>
            )}

            {tasks.length > 0 && (
            <p className="task-summary">
              Completed: {tasks.filter((task) => task.completed).length} / {tasks.length}
            </p>
            )}
          </section>
        ) : activePage === "Notes" ? (
          <section className="panel page-panel notes-page-panel">
            <h2>Notes</h2>
            <p>Your saved knowledge and ideas.</p>

            {notes.length === 0 ? (
              <div className="notes-empty-state">
                <h3>No notes yet</h3>
                <p>Capture your thoughts and ideas to get started.</p>
                <button type="button" onClick={openNoteCapture}>
                  Create Note
                </button>
              </div>
            ) : (
              <div role="list" aria-label="Saved notes">
              {notes.map((note, index) => (
              <div className="note-row" role="listitem" key={`${note.title}-${index}`}>
                <span className={`note-dot ${note.color}`}></span>
                <span className="note-title">{note.title}</span>
                <span className="note-category">{note.category}</span>
                <span className="note-date">{note.date}</span>
              </div>
              ))}
              </div>
            )}
          </section>
       ) : activePage === "Areas" ? (
    <section className="panel page-panel">
        <h2>My Areas</h2>
        <p>Organize your ongoing responsibilities and life categories.</p>

        {/* Add Area Form */}
        <form className="workspace-form" onSubmit={addArea} aria-label="Area form">
        <label className="sr-only" htmlFor="area-name">Area name</label>
        <input
            id="area-name"
            type="text"
            value={areaName}
            aria-invalid={Boolean(formErrors["Area name"])}
            aria-describedby={formErrors["Area name"] ? "area-name-error" : undefined}
            onChange={(event) => {
              setAreaName(event.target.value);
              clearFormError("Area name");
            }}
            placeholder="Enter area name"
            
          />

          {formErrors["Area name"] && (
            <small id="area-name-error" className="form-error" role="alert">
              {formErrors["Area name"]}
            </small>
          )}

            <label className="sr-only" htmlFor="area-description">Area description</label>
            <input
                id="area-description"
                type="text"
                value={areaDescription}
                onChange={(event) => setAreaDescription(event.target.value)}
                placeholder="Enter description"
            />

            <label className="sr-only" htmlFor="area-category">Area category</label>
            <select
                id="area-category"
                value={areaCategory}
                onChange={(event) => setAreaCategory(event.target.value)}
            >
                <option>Professional</option>
                <option>Personal</option>
                <option>Learning</option>
                <option>Finance</option>
            </select>

            
            <button type="submit" disabled={isSaving || isLoadingWorkspace}>
    {isEditingArea ? "Update Area" : "+ Add Area"}
</button>

{isEditingArea && (
    <button
        type="button"
        onClick={() => {
            setAreaName("");
            setAreaDescription("");
            setAreaCategory("Professional");
            setEditingAreaId(null);
            setIsEditingArea(false);
        }}
    >
        Cancel
    </button>
)}
        </form>

        {/* Areas List */}
        <div className="workspace-list" role="list" aria-label="Areas">
          {areas.map((area) => (
    <div className="workspace-item" role="listitem" key={area.id}>
        <div>
            <h3>{area.name}</h3>
            <small>{area.description}</small>
        </div>

        <span className="status-label">
            {area.category}
        </span>

        <div className="action-buttons">
           <button
    type="button"
    aria-label={`Edit area ${area.name}`}
    onClick={() => startEditArea(area)}
>
    Edit
</button>

            <button
                type="button"
                aria-label={`Delete area ${area.name}`}
                onClick={() => deleteArea(area.id)}
            >
                Delete
            </button>
        </div>
    </div>
))}
        </div>

        {areas.length === 0 && (
            <p>No areas created yet. Add your first area!</p>
        )}
    </section>

) : activePage === "Resources" ? (
    <section className="panel page-panel">
        <div className="panel-heading">
            <div>
                <h2>My Resources</h2>
                <p>Save and organize useful learning materials.</p>
            </div>

            <span className="status-label">
                {resources.length} Resources
            </span>
        </div>

        {/* Add / Edit Resource Form */}
        <form className="workspace-form" onSubmit={saveResource} aria-label="Resource form" noValidate>
            <label className="sr-only" htmlFor="resource-title">Resource title</label>
            <input
                id="resource-title"
                type="text"
                placeholder="Resource title"
                value={resourceTitle}
                aria-invalid={Boolean(formErrors["Resource title"])}
                aria-describedby={formErrors["Resource title"] ? "resource-title-error" : undefined}
                onChange={(event) =>{
                    setResourceTitle(event.target.value);
                      clearFormError("Resource title");
                }}
                
            />
            {formErrors["Resource title"] && (
  <small id="resource-title-error" className="form-error" role="alert">
    {formErrors["Resource title"]}
  </small>
)}

            <label className="sr-only" htmlFor="resource-url">Resource URL</label>
            <input
  id="resource-url"
  type="url"
  placeholder="Resource URL (https://...)"
  value={resourceUrl}
  aria-invalid={Boolean(formErrors["Resource URL"])}
  aria-describedby={formErrors["Resource URL"] ? "resource-url-error" : undefined}
  onChange={(event) => {
    setResourceUrl(event.target.value);
    clearFormError("Resource URL");
  }}
  
/>

{formErrors["Resource URL"] && (
  <small id="resource-url-error" className="form-error" role="alert">
    {formErrors["Resource URL"]}
  </small>
)}
            <label className="sr-only" htmlFor="resource-category">Resource category</label>
            <select
                id="resource-category"
                value={resourceCategory}
                onChange={(event) =>
                    setResourceCategory(event.target.value)
                }
            >
                <option value="Learning">Learning</option>
                <option value="Documentation">Documentation</option>
                <option value="SAP Fiori">SAP Fiori</option>
                <option value="Development">Development</option>
                <option value="Tools">Tools</option>
                <option value="Other">Other</option>
            </select>

            <button type="submit" disabled={isSaving || isLoadingWorkspace}>
                {editingResourceId !== null
                    ? "Update Resource"
                    : "+ Add Resource"}
            </button>

            {editingResourceId !== null && (
                <button
                    type="button"
                    onClick={resetResourceForm}
                >
                    Cancel
                </button>
            )}
        </form>

        {/* Search and Filter */}
        <div className="resource-filters">
            <label className="sr-only" htmlFor="resource-search">Search resources</label>
            <input
                id="resource-search"
                type="search"
                placeholder="Search resources..."
                value={searchResource}
                onChange={(event) =>
                    setSearchResource(event.target.value)
                }
            />

            <label className="sr-only" htmlFor="resource-filter-category">Filter resources by category</label>
            <select
                id="resource-filter-category"
                value={filterResourceCategory}
                onChange={(event) =>
                    setFilterResourceCategory(event.target.value)
                }
            >
                <option value="All">All Categories</option>
                <option value="Learning">Learning</option>
                <option value="Documentation">Documentation</option>
                <option value="SAP Fiori">SAP Fiori</option>
                <option value="Development">Development</option>
                <option value="Tools">Tools</option>
                <option value="Other">Other</option>
            </select>
        </div>

        {/* Resources Cards */}
        <div className="resource-grid" role="list" aria-label="Resources">
            {filteredResources.map((resource) => (
                <div className="resource-card" role="listitem" key={resource.id}>
                    <span className="status-label">
                        {resource.category}
                    </span>

                    <h3>{resource.title}</h3>

                    <a
                        href={resource.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${resource.title} in a new tab`}
                    >
                        Open Resource ↗
                    </a>

                    <div className="action-buttons">
                        <button
                            type="button"
                            aria-label={`Edit resource ${resource.title}`}
                            onClick={() => startEditResource(resource)}
                        >
                            Edit
                        </button>

                        <button
                            type="button"
                            aria-label={`Delete resource ${resource.title}`}
                            onClick={() => deleteResource(resource.id)}
                        >
                            Delete
                        </button>
                    </div>
                </div>
            ))}
        </div>

        {filteredResources.length === 0 && (
            <p className="empty-message">
                No resources found. Try another search or add a resource.
            </p>
        )}
    </section>
) : activePage === "Settings" ? (
  <section className="panel page-panel settings-page">

    <h2>Settings</h2>
    <p>Manage your ResearchFlow preferences and workspace.</p>

    {/* 1. Profile Settings */}
    <div className="settings-card">
      <h3>Profile Settings</h3>
      <p>Update your display name.</p>

      <form className="workspace-form" onSubmit={saveProfile} aria-label="Profile form">
       
        <label className="sr-only" htmlFor="profile-name">Profile name</label>
        <input
  id="profile-name"
  type="text"
  value={profileInput}
  aria-invalid={Boolean(formErrors["Profile name"])}
  aria-describedby={formErrors["Profile name"] ? "profile-name-error" : undefined}
  onChange={(event) => {
    setProfileInput(event.target.value);
    clearFormError("Profile name");
  }}
  placeholder="Enter your name"
  
/>

{formErrors["Profile name"] && (
  <small id="profile-name-error" className="form-error" role="alert">
    {formErrors["Profile name"]}
  </small>
)}

        <button type="submit" disabled={isSaving || isLoadingWorkspace}>Save Profile</button>
      </form>

      <small>Current profile: {displayName}</small>
    </div>

    {/* 2. Appearance */}
    <div className="settings-card">
      <h3>Appearance</h3>
      <p>Choose your preferred application theme.</p>

      <div className="settings-actions">
        <button
          type="button"
          className={theme === "dark" ? "selected-theme" : ""}
          onClick={() => changeTheme("dark")}
        >
          Dark Mode
        </button>

        <button
          type="button"
          className={theme === "light" ? "selected-theme" : ""}
          onClick={() => changeTheme("light")}
        >
          Light Mode
        </button>
      </div>

      <small>Current theme: {theme}</small>
    </div>

    {/* 3. Data Management */}
    <div className="settings-card">
      <h3>Data Management</h3>
      <p>Back up or reset your workspace data.</p>

      <div className="settings-actions">
        <button type="button" onClick={exportWorkspace}>
          Export Workspace
        </button>

        <button
          type="button"
          className="danger-button"
          onClick={resetWorkspace}
        >
          Reset Workspace
        </button>
      </div>
    </div>

    {/* 4. About */}
    <div className="settings-card">
      <h3>About ResearchFlow</h3>

      <div className="about-details">
        <p><strong>Application:</strong> ResearchFlow</p>
        <p><strong>Version:</strong> 1.0.0</p>
        <p><strong>Description:</strong> Personal knowledge and productivity workspace.</p>
        <p><strong>AI Assistant:</strong> QAssist powered by Google Gemini</p>
      </div>
    </div>

  </section>
) : (
  <section className="panel page-panel">
    <h2>{activePage}</h2>
    <p>This section is ready for the next development step.</p>
  </section>
)}
      </main>

      <aside className="right-panel" aria-label="Assistant and capture tools" inert={confirmDialog.isOpen}>
        <section className="assistant-section" aria-labelledby="qassist-heading">
          <div className="assistant-heading">
    <h3 id="qassist-heading">QAssist</h3>

    <button
        type="button"
        className="clear-chat-button"
        aria-label={`Clear QAssist chat (${messages.length} messages)`}
        onClick={() => {
            void runMutation(async () => {
              await apiRequest("/messages", { method: "DELETE" });
              setMessages([]);
              showToast("QAssist conversation cleared.", "success");
            });
        }}
        disabled={messages.length === 0 || isSaving || isLoadingWorkspace}
    >
        Clear Chat
    </button>
</div>

          <div className="chat-messages" role="log" aria-label="QAssist conversation" aria-relevant="additions text" aria-busy={isLoading}>
            {messages.map((message, index) => (
              <div className={`message ${message.type}`} key={index}>
                {message.type === "assistant" && <span className="assistant-icon" aria-hidden="true">⌕</span>}
                <div className="message-content">
                  {message.type === "assistant" ? (
                      <ReactMarkdown>
                          {message.text}
                      </ReactMarkdown>
                  ) : (
                      <p>{message.text}</p>
                  )}
              </div>
              </div>
            ))}
                {/* Loading indicator */}
                {isLoading && (
                    <div className="message assistant" role="status">
                        <span className="assistant-icon" aria-hidden="true">⌕</span>
                        <div className="message-content">
                            <p>QAssist is thinking...</p>
                        </div>
                    </div>
                )}
          </div>

         
          <form
    className="chat-input"
    onSubmit={(event) => {
        event.preventDefault();
        sendMessage();
    }}
>
    <label className="sr-only" htmlFor="qassist-input">Ask QAssist a question</label>
    <input id="qassist-input" type="text"
        value={chatInput}
        onChange={(event) => setChatInput(event.target.value)}
        placeholder="Ask anything..."
        disabled={isLoading || isLoadingWorkspace || Boolean(workspaceError)}
        required
    />

    <button
        type="submit"
        aria-label="Send message"
        disabled={isLoading || isLoadingWorkspace || Boolean(workspaceError) || !chatInput.trim()}
    >
        {isLoading ? "..." : "↑"}
    </button>
</form>
          
          <p className="ai-disclaimer">
    Powered by Google Gemini · AI responses may be inaccurate
</p>
        </section>

        <section className="capture-section" aria-labelledby="capture-heading">
          <h3 id="capture-heading">Capture</h3>
          <div className="capture-tabs" role="group" aria-label="Capture type">
            {["Web", "Note", "File"].map((type) => (
              <button
                type="button"
                key={type}
                className={captureType === type ? "selected" : ""}
                aria-pressed={captureType === type}
                onClick={() => setCaptureType(type)}
              >
                <span aria-hidden="true">
                  {type === "Web" ? "✣" : type === "Note" ? "▤" : "▱"}
                </span>{" "}
                {type}
              </button>
            ))}
          </div>

          <div className="capture-input">
           <label className="sr-only" htmlFor="capture-input">
             {captureType === "Note" ? "Note title" : captureType === "Web" ? "Web resource or title" : "File name"}
           </label>
           <input
  id="capture-input"
  ref={captureInputRef}
  value={captureValue}
  aria-invalid={Boolean(formErrors["Capture input"])}
  aria-describedby={formErrors["Capture input"] ? "capture-input-error" : undefined}
  onChange={(event) => {
    setCaptureValue(event.target.value);
    clearFormError("Capture input");
  }}
  placeholder={
    captureType === "Web"
      ? "Paste a web link or resource title"
      : captureType === "Note"
      ? "Write a note title"
      : "Enter a file name"
  }
/>

{formErrors["Capture input"] && (
  <small id="capture-input-error" className="form-error" role="alert">
    {formErrors["Capture input"]}
  </small>
)}
            <button type="button" onClick={saveCapture} disabled={isSaving || isLoadingWorkspace}>Save</button>
          </div>
          <p className="capture-hint">✧ Turn anything into knowledge.</p>
        </section>
      </aside>
    </div>
  );
}

export default App;
