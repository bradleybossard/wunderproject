const STORAGE_KEY = 'projects';

document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('projectId');

    if (!projectId) {
        document.body.innerHTML = '<div class="container">Project ID not found.</div>';
        return;
    }

    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];

    if (!project) {
        document.body.innerHTML = '<div class="container">Project not found.</div>';
        return;
    }

    renderProject(project);
    setupNavigation(projectId, projects);

    document.getElementById('launch-project-btn').addEventListener('click', () => launchProject(project));
    document.getElementById('close-matching-btn').addEventListener('click', () => closeMatchingTabs(project));
    document.getElementById('delete-project-btn').addEventListener('click', () => deleteProject(projectId));

    // TODO Listeners
    document.getElementById('add-todo-btn').addEventListener('click', () => addTodo(projectId));
    document.getElementById('new-todo-input').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addTodo(projectId);
    });

    // Settings & Data Management
    const settingsBtn = document.getElementById('settings-btn');
    const settingsDropdown = document.getElementById('settings-dropdown');
    const exportBtn = document.getElementById('export-json-btn');
    const importBtn = document.getElementById('import-json-btn');
    const closeAllMatchingBtn = document.getElementById('close-all-matching-btn');
    const fileInput = document.getElementById('import-file-input');

    settingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        settingsDropdown.classList.toggle('hidden');
    });

    document.addEventListener('click', () => {
        if (!settingsDropdown.classList.contains('hidden')) {
            settingsDropdown.classList.add('hidden');
        }
    });

    settingsDropdown.addEventListener('click', (e) => e.stopPropagation());

    exportBtn.addEventListener('click', () => {
        exportProjects();
        settingsDropdown.classList.add('hidden');
    });

    importBtn.addEventListener('click', () => {
        fileInput.click();
        settingsDropdown.classList.add('hidden');
    });

    closeAllMatchingBtn.addEventListener('click', () => {
        closeAllMatchingTabsGlobal();
        settingsDropdown.classList.add('hidden');
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            importProjects(e.target.files[0]);
        }
        e.target.value = ''; // Reset input
    });
});

function setupNavigation(currentId, projects) {
    const sortedIds = Object.keys(projects).sort((a, b) => projects[b].createdAt - projects[a].createdAt);
    const currentIndex = sortedIds.indexOf(currentId);

    if (currentIndex === -1) return;

    const prevIndex = (currentIndex - 1 + sortedIds.length) % sortedIds.length;
    const nextIndex = (currentIndex + 1) % sortedIds.length;

    const prevId = sortedIds[prevIndex];
    const nextId = sortedIds[nextIndex];

    document.getElementById('prev-project-btn').addEventListener('click', () => {
        window.location.search = `?projectId=${prevId}`;
    });

    document.getElementById('next-project-btn').addEventListener('click', () => {
        window.location.search = `?projectId=${nextId}`;
    });
}

function renderProject(project) {
    document.getElementById('project-name').textContent = project.name;
    document.getElementById('project-date').textContent = `Created: ${new Date(project.createdAt).toLocaleString()}`;

    const list = document.getElementById('window-list');
    const winTemplate = document.getElementById('window-template');
    const tabTemplate = document.getElementById('tab-template');

    // Clear existing list before re-rendering
    list.innerHTML = '';

    project.windows.forEach((win, index) => {
        const winNode = winTemplate.content.cloneNode(true);
        winNode.querySelector('.window-index').textContent = win.name || (index + 1);
        // If it's a custom name, maybe we don't want "Window " prefix? 
        // The HTML has "Window <span class='window-index'></span>".
        // If I set textContent of window-index to "My Name", it says "Window My Name".
        // I should probably change the HTML structure or logic to handle this better.
        // For now, let's just replace the whole title if it's a custom name.

        const titleSpan = winNode.querySelector('.window-title');
        if (win.name) {
            titleSpan.textContent = win.name;
        } else {
            titleSpan.innerHTML = `Window <span class="window-index">${index + 1}</span>`;
        }

        winNode.querySelector('.tab-count').textContent = `${win.tabs.length} tab${win.tabs.length !== 1 ? 's' : ''}`;

        // Actions
        winNode.querySelector('.launch-btn').addEventListener('click', () => launchWindow(win));
        winNode.querySelector('.rename-btn').addEventListener('click', () => renameWindow(project.id, index));
        winNode.querySelector('.delete-btn').addEventListener('click', () => deleteWindow(project.id, index));

        const tabList = winNode.querySelector('.tab-list');

        win.tabs.forEach((tab, tabIndex) => {
            const tabNode = tabTemplate.content.cloneNode(true);
            const link = tabNode.querySelector('.tab-link');
            link.href = tab.url;
            link.textContent = tab.title || tab.url;


            const img = tabNode.querySelector('.tab-favicon');
            // Use a default icon or try to get one from Google's service if we don't have it
            img.src = tab.favIconUrl || `https://www.google.com/s2/favicons?domain=${new URL(tab.url).hostname}`;

            tabNode.querySelector('.delete-tab-btn').addEventListener('click', () => deleteTab(project.id, index, tabIndex));

            tabList.appendChild(tabNode);
        });

        list.appendChild(winNode);
    });

    renderTodos(project);
}

async function deleteTab(projectId, windowIndex, tabIndex) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];
    if (!project) return;

    const win = project.windows[windowIndex];
    if (!win) return;

    win.tabs.splice(tabIndex, 1);

    // Optional: If window is empty, could delete window. 
    // For now, we keep the empty window container as per plan.

    project.updatedAt = Date.now();
    await chrome.storage.local.set({ [STORAGE_KEY]: projects });
    renderProject(project);
}

async function renameWindow(projectId, windowIndex) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];
    if (!project) return;

    const currentName = project.windows[windowIndex].name || `Window ${windowIndex + 1}`;
    const newName = prompt("Enter new window name:", currentName);

    if (newName !== null) { // Allow empty string to reset to default if desired, or check for empty
        project.windows[windowIndex].name = newName.trim();
        project.updatedAt = Date.now();
        await chrome.storage.local.set({ [STORAGE_KEY]: projects });
        renderProject(project);
    }
}

async function launchWindow(winData) {
    const createData = {
        url: winData.tabs.map(t => t.url),
        state: winData.state === 'minimized' ? 'normal' : (winData.state || 'normal'), // Avoid minimized if possible or handle carefully
        top: winData.top,
        left: winData.left,
        width: winData.width,
        height: winData.height
    };

    try {
        await chrome.windows.create(createData);
    } catch (e) {
        console.error('Error launching window:', e);
        // Fallback if state/bounds cause issues
        await chrome.windows.create({ url: createData.url });
    }
}

async function deleteWindow(projectId, windowIndex) {
    if (!confirm('Are you sure you want to delete this window from the project?')) return;

    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];

    if (!project) return;

    project.windows.splice(windowIndex, 1);
    project.updatedAt = Date.now();

    await chrome.storage.local.set({ [STORAGE_KEY]: projects });

    // Re-render
    renderProject(project);
}

async function launchProject(project) {
    for (const win of project.windows) {
        await launchWindow(win);
    }
}

async function closeMatchingTabs(project) {
    if (!confirm('Are you sure you want to close all currently open tabs that match URLs in this project?')) return;

    const projectUrls = new Set();
    project.windows.forEach(win => {
        win.tabs.forEach(tab => {
            projectUrls.add(tab.url);
        });
    });

    const tabs = await chrome.tabs.query({});
    const tabsToClose = tabs.filter(tab => projectUrls.has(tab.url)).map(tab => tab.id);

    if (tabsToClose.length > 0) {
        await chrome.tabs.remove(tabsToClose);
    } else {
        alert('No matching tabs found.');
    }
}

async function deleteProject(projectId) {
    if (!confirm('Are you sure you want to delete this entire project?')) return;

    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};

    delete projects[projectId];

    await chrome.storage.local.set({ [STORAGE_KEY]: projects });

    // Close the tab
    window.close();
}

function renderTodos(project) {
    const list = document.getElementById('todo-list');
    list.innerHTML = '';
    const template = document.getElementById('todo-item-template');
    const todos = project.todos || [];

    todos.forEach((todo, index) => {
        const node = template.content.cloneNode(true);
        const item = node.querySelector('.todo-item');
        const checkbox = node.querySelector('.todo-checkbox');
        const text = node.querySelector('.todo-text');
        const deleteBtn = node.querySelector('.delete-todo-btn');

        text.textContent = todo.text;
        checkbox.checked = todo.completed;

        if (todo.completed) {
            item.classList.add('completed');
        }

        checkbox.addEventListener('change', () => toggleTodo(project.id, index));
        deleteBtn.addEventListener('click', () => deleteTodo(project.id, index));

        list.appendChild(node);
    });
}

async function addTodo(projectId) {
    const input = document.getElementById('new-todo-input');
    const text = input.value.trim();

    if (!text) return;

    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];
    if (!project) return;
    if (!project.todos) {
        project.todos = [];
    }

    project.todos.push({ text, completed: false });
    project.updatedAt = Date.now();

    await chrome.storage.local.set({ [STORAGE_KEY]: projects });

    input.value = '';
    renderTodos(project);
}

async function exportProjects() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const dataStr = JSON.stringify(projects, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `projects_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

async function importProjects(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const importedProjects = JSON.parse(e.target.result);
            if (typeof importedProjects !== 'object' || importedProjects === null) {
                alert('Invalid JSON file.');
                return;
            }

            // Merge logic: For now, we'll just merge by ID. 
            // If ID exists, overwrite? Or maybe prompt?
            // Let's overwrite for simplicity as per "Import" usually implies restoring.
            // Or better, merge: keep existing if not in import, add/overwrite from import.

            const result = await chrome.storage.local.get(STORAGE_KEY);
            const currentProjects = result[STORAGE_KEY] || {};

            const mergedProjects = { ...currentProjects, ...importedProjects };

            await chrome.storage.local.set({ [STORAGE_KEY]: mergedProjects });

            alert('Projects imported successfully!');
            location.reload(); // Reload to show changes

        } catch (err) {
            console.error('Error parsing JSON:', err);
            alert('Error parsing JSON file.');
        }
    };
    reader.readAsText(file);
}

async function closeAllMatchingTabsGlobal() {
    if (!confirm('Are you sure you want to close ALL open tabs that match URLs in ANY of your projects?')) return;

    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const allUrls = new Set();

    Object.values(projects).forEach(project => {
        if (project.windows) {
            project.windows.forEach(win => {
                if (win.tabs) {
                    win.tabs.forEach(tab => {
                        allUrls.add(tab.url);
                    });
                }
            });
        }
    });

    const tabs = await chrome.tabs.query({});
    const tabsToClose = tabs.filter(tab => allUrls.has(tab.url)).map(tab => tab.id);

    if (tabsToClose.length > 0) {
        await chrome.tabs.remove(tabsToClose);
        alert(`Closed ${tabsToClose.length} matching tabs.`);
    } else {
        alert('No matching tabs found across any projects.');
    }
}


async function toggleTodo(projectId, index) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];
    if (!project || !project.todos) return;

    project.todos[index].completed = !project.todos[index].completed;
    project.updatedAt = Date.now();

    await chrome.storage.local.set({ [STORAGE_KEY]: projects });
    renderTodos(project);
}

async function deleteTodo(projectId, index) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const projects = result[STORAGE_KEY] || {};
    const project = projects[projectId];
    if (!project || !project.todos) return;

    project.todos.splice(index, 1);
    project.updatedAt = Date.now();

    await chrome.storage.local.set({ [STORAGE_KEY]: projects });
    renderTodos(project);
}
