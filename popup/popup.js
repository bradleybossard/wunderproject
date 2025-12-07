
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
                    title: tab.title,
                    favIconUrl: tab.favIconUrl,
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

        await this.addCurrentWindowToProject(projectId);
        document.getElementById('save-options').classList.add('hidden');
    }

    async addCurrentWindowToProject(projectId) {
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
                title: tab.title,
                favIconUrl: tab.favIconUrl,
                active: tab.active,
                pinned: tab.pinned
            }))
        });

        project.updatedAt = Date.now();
        await this.saveProjects();
    }

    async handleSwitchProject(projectId) {
        const project = this.projects[projectId];

        console.log("project = ", project)
        if (!project) return;

        // 1. Open new windows
        for (const winData of project.windows) {
            const createData = {
                url: winData.tabs.map(t => t.url),
                //state: winData.state,
                state: "normal",
                top: winData.top,
                left: winData.left,
                width: winData.width,
                height: winData.height
            };
            // Note: 'state' cannot be combined with some other options in some versions, but usually fine.
            // If minimized/maximized, dimensions might be ignored.

            console.log("createData = ", createData)

            await chrome.windows.create(createData);
        }
    }

    async handleViewProject(projectId) {
        chrome.tabs.create({ url: `popup/project-detail.html?projectId=${projectId}` });
    }

    async handleCloseMatchingTabs(projectId) {
        const project = this.projects[projectId];
        if (!project) return;

        if (!confirm(`Close all open tabs matching URLs in "${project.name}"?`)) return;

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
            clone.querySelector('.add-window-btn').addEventListener('click', async () => {
                await this.addCurrentWindowToProject(id);
                // Visual feedback could be nice, but for now just re-render happens via saveProjects
            });
            clone.querySelector('.view-btn').addEventListener('click', () => this.handleViewProject(id));
            clone.querySelector('.close-matching-btn').addEventListener('click', () => this.handleCloseMatchingTabs(id));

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
