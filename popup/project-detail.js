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
});

function renderProject(project) {
    document.getElementById('project-name').textContent = project.name;
    document.getElementById('project-date').textContent = `Created: ${new Date(project.createdAt).toLocaleString()}`;

    const list = document.getElementById('window-list');
    const winTemplate = document.getElementById('window-template');
    const tabTemplate = document.getElementById('tab-template');

    project.windows.forEach((win, index) => {
        const winNode = winTemplate.content.cloneNode(true);
        winNode.querySelector('.window-index').textContent = index + 1;
        winNode.querySelector('.tab-count').textContent = `${win.tabs.length} tab${win.tabs.length !== 1 ? 's' : ''}`;

        const tabList = winNode.querySelector('.tab-list');

        win.tabs.forEach(tab => {
            const tabNode = tabTemplate.content.cloneNode(true);
            const link = tabNode.querySelector('.tab-link');
            link.href = tab.url;
            link.textContent = tab.title || tab.url; // Fallback if title isn't saved, though we usually only saved URL. Wait, did we save title?

            // Check if we saved title/favIconUrl. In popup.js we only saved url, active, pinned.
            // We should probably update the save logic to include title and favIconUrl for better UX, 
            // but for now we'll just show URL.

            const img = tabNode.querySelector('.tab-favicon');
            // Use a default icon or try to get one from Google's service if we don't have it
            img.src = `https://www.google.com/s2/favicons?domain=${new URL(tab.url).hostname}&sz=32`;

            tabList.appendChild(tabNode);
        });

        list.appendChild(winNode);
    });
}
