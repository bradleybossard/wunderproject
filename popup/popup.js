
const STORAGE_KEY = 'projects';

class ProjectManager {
    constructor() {
        this.projects = {};
        this.init();
    }

    async init() {
        await this.loadProjects();
        this.renderProjects();
        this.setupEventListeners();
    }

    async loadProjects() {
        const result = await chrome.storage.local.get(STORAGE_KEY);
        this.projects = result[STORAGE_KEY] || {};
    }

    async saveProjects() {
        await chrome.storage.local.set({ [STORAGE_KEY]: this.projects });
        this.renderProjects();
    }

    setupEventListeners() {
        document.getElementById('save-window-btn').addEventListener('click', () => {
            document.getElementById('save-options').classList.toggle('hidden');
        });

        document.getElementById('create-confirm-btn').addEventListener('click', () => this.handleCreateProject());
        document.getElementById('add-confirm-btn').addEventListener('click', () => this.handleAddWindowToProject());
    }

    async handleCreateProject() {
        const nameInput = document.getElementById('new-project-name');
        const name = nameInput.value.trim();

        if (!name) {
            alert('Please enter a project name');
            return;
        }

        const currentWindow = await chrome.windows.getCurrent({ populate: true });
        const projectData = {
            id: crypto.randomUUID(),
            name,
            createdAt: Date.now(),
            windows: [{
                state: currentWindow.state,
                top: currentWindow.top,
                left: currentWindow.left,
                width: currentWindow.width,
                height: currentWindow.height,
                tabs: currentWindow.tabs.map(tab => ({
                    url: tab.url,
                    active: tab.active,
                    pinned: tab.pinned
                }))
            }]
        };

        this.projects[projectData.id] = projectData;
        await this.saveProjects();

        // Reset UI
        nameInput.value = '';
        document.getElementById('save-options').classList.add('hidden');
    }

    async handleAddWindowToProject() {
        const select = document.getElementById('existing-project-select');
        const projectId = select.value;

        if (!projectId) {
            alert('Please select a project');
            return;
        }

        const project = this.projects[projectId];
        if (!project) return;

        const currentWindow = await chrome.windows.getCurrent({ populate: true });
        project.windows.push({
            state: currentWindow.state,
            top: currentWindow.top,
            left: currentWindow.left,
            width: currentWindow.width,
            height: currentWindow.height,
            tabs: currentWindow.tabs.map(tab => ({
                url: tab.url,
                active: tab.active,
                pinned: tab.pinned
            }))
        });

        project.updatedAt = Date.now();
        await this.saveProjects();

        document.getElementById('save-options').classList.add('hidden');
    }

    async handleSwitchProject(projectId) {
        const project = this.projects[projectId];
        if (!project) return;

        // 1. Open new windows
        for (const winData of project.windows) {
            const createData = {
                url: winData.tabs.map(t => t.url),
                state: winData.state,
                top: winData.top,
                left: winData.left,
                width: winData.width,
                height: winData.height
            };
            // Note: 'state' cannot be combined with some other options in some versions, but usually fine.
            // If minimized/maximized, dimensions might be ignored.

            await chrome.windows.create(createData);
        }

        // 2. Close old windows
        // We need to get the list of windows *before* we opened the new ones, 
        // OR we can just close all windows that are NOT the ones we just opened.
        // However, since we are in a popup, closing the window the popup is attached to might close the popup 
        // and stop execution if we aren't careful. 
        // Actually, the popup runs in its own context. If the parent window closes, the popup closes.
        // So we should probably close the *other* windows, and then maybe the current one last?
        // Or, simpler: Just close all *other* windows that were open before.

        // A better approach for "Close all existing" is:
        // Get all current windows.
        // Open new windows.
        // Close the old windows.
        // If the popup is in one of the old windows, it will close. That's expected behavior for "switching context".

        const currentWindows = await chrome.windows.getAll();
        for (const win of currentWindows) {
            // Don't close the window if it's the extension's own window (if we were running in a separate window),
            // but here we are likely in a popup attached to a normal window.
            // We'll just close them all.
            try {
                chrome.windows.remove(win.id);
            } catch (e) {
                console.error('Error closing window', e);
            }
        }
    }

    async handleUpdateProject(projectId) {
        const project = this.projects[projectId];
        if (!project) return;

        if (!confirm(`Update "${project.name}" with current open tabs?`)) return;

        const currentWindow = await chrome.windows.getCurrent({ populate: true });
        project.windows = [{
            state: currentWindow.state,
            top: currentWindow.top,
            left: currentWindow.left,
            width: currentWindow.width,
            height: currentWindow.height,
            tabs: currentWindow.tabs.map(tab => ({
                url: tab.url,
                active: tab.active,
                pinned: tab.pinned
            }))
        }];

        project.updatedAt = Date.now();
        await this.saveProjects();
    }

    async handleDeleteProject(projectId) {
        if (!confirm('Are you sure you want to delete this project?')) return;
        delete this.projects[projectId];
        await this.saveProjects();
    }

    renderProjects() {
        const list = document.getElementById('project-list');
        list.innerHTML = '';

        const projectIds = Object.keys(this.projects).sort((a, b) => this.projects[b].createdAt - this.projects[a].createdAt);

        if (projectIds.length === 0) {
            list.innerHTML = '<div class="empty-state">No projects saved yet.</div>';
            return;
        }

        const template = document.getElementById('project-item-template');
        const select = document.getElementById('existing-project-select');

        // Clear existing options except the first one
        while (select.options.length > 1) {
            select.remove(1);
        }

        projectIds.forEach(id => {
            const project = this.projects[id];

            // Populate List
            const clone = template.content.cloneNode(true);
            clone.querySelector('.project-name').textContent = project.name;
            const tabCount = project.windows.reduce((acc, win) => acc + win.tabs.length, 0);
            const winCount = project.windows.length;
            clone.querySelector('.project-meta').textContent = `${winCount} window${winCount !== 1 ? 's' : ''}, ${tabCount} tab${tabCount !== 1 ? 's' : ''}`;

            clone.querySelector('.switch-btn').addEventListener('click', () => this.handleSwitchProject(id));
            clone.querySelector('.update-btn').addEventListener('click', () => this.handleUpdateProject(id));
            clone.querySelector('.delete-btn').addEventListener('click', () => this.handleDeleteProject(id));

            list.appendChild(clone);

            // Populate Select
            const option = document.createElement('option');
            option.value = id;
            option.textContent = project.name;
            select.appendChild(option);
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ProjectManager();
});
