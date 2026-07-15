(() => {
  'use strict';

  const STORAGE_KEY = 'myDailyLifeData';
  const DEFAULT_TASK_TITLES = ['Su iç', 'Yatağı topla', 'Kahvaltı yap', '10 dakika yürüyüş', 'İngilizce çalış'];
  const DATE_LOCALE = 'tr-TR';

  const elements = {};
  let state = loadState();
  let toastTimer;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    cacheElements();
    processDailyReset();
    bindEvents();
    applyTheme(state.settings.theme);
    renderAll();
    registerServiceWorker();
  }

  function cacheElements() {
    elements.currentDate = document.querySelector('#current-date');
    elements.progressCount = document.querySelector('#progress-count');
    elements.progressPercentage = document.querySelector('#progress-percentage');
    elements.progressBar = document.querySelector('#progress-bar');
    elements.todayTaskList = document.querySelector('#today-task-list');
    elements.historyList = document.querySelector('#history-list');
    elements.routineList = document.querySelector('#routine-list');
    elements.taskForm = document.querySelector('#task-form');
    elements.taskTitle = document.querySelector('#task-title');
    elements.importFile = document.querySelector('#import-file');
    elements.toast = document.querySelector('#toast');
  }

  function bindEvents() {
    document.querySelectorAll('.nav-button').forEach((button) => {
      button.addEventListener('click', () => switchView(button.dataset.view));
    });

    elements.taskForm.addEventListener('submit', handleAddTask);
    elements.todayTaskList.addEventListener('change', handleTodayTaskToggle);
    elements.todayTaskList.addEventListener('click', handleTaskAction);
    elements.routineList.addEventListener('click', handleTaskAction);
    document.querySelectorAll('input[name="theme"]').forEach((radio) => {
      radio.addEventListener('change', handleThemeChange);
    });
    document.querySelector('#export-button').addEventListener('click', exportData);
    elements.importFile.addEventListener('change', importData);
    document.querySelector('#reset-button').addEventListener('click', resetData);
  }

  function createDefaultState() {
    const now = new Date().toISOString();
    return {
      version: 1,
      lastActiveDate: getLocalDateKey(),
      tasks: DEFAULT_TASK_TITLES.map((title) => ({
        id: createId(),
        title,
        completed: false,
        createdAt: now
      })),
      history: [],
      settings: { theme: 'system' }
    };
  }

  function loadState() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();

    try {
      const parsed = JSON.parse(raw);
      if (!isValidState(parsed)) throw new Error('Geçersiz veri yapısı');
      return parsed;
    } catch (error) {
      console.error('Kayıtlı veriler okunamadı:', error);
      return createDefaultState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getLocalDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function createId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function processDailyReset() {
    const today = getLocalDateKey();
    if (state.lastActiveDate === today) return;

    const totalCount = state.tasks.length;
    const completedCount = state.tasks.filter((task) => task.completed).length;
    const percentage = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

    if (state.lastActiveDate) {
      const existingIndex = state.history.findIndex((item) => item.date === state.lastActiveDate);
      const historyItem = { date: state.lastActiveDate, completedCount, totalCount, percentage };
      if (existingIndex >= 0) state.history[existingIndex] = historyItem;
      else state.history.push(historyItem);
    }

    state.history = state.history
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    state.tasks.forEach((task) => { task.completed = false; });
    state.lastActiveDate = today;
    saveState();
  }

  function renderAll() {
    elements.currentDate.textContent = formatDisplayDate(getLocalDateKey());
    renderToday();
    renderRoutines();
    renderHistory();
    syncThemeControls();
  }

  function renderToday() {
    const completedCount = state.tasks.filter((task) => task.completed).length;
    const totalCount = state.tasks.length;
    const percentage = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

    elements.progressCount.textContent = `${completedCount} / ${totalCount} tamamlandı`;
    elements.progressPercentage.textContent = `%${percentage}`;
    elements.progressBar.style.width = `${percentage}%`;
    elements.progressBar.parentElement.setAttribute('aria-valuenow', String(percentage));

    renderTaskCollection(elements.todayTaskList, { showCheckbox: true, showOrderButtons: false });
  }

  function renderRoutines() {
    renderTaskCollection(elements.routineList, { showCheckbox: false, showOrderButtons: true });
  }

  function renderTaskCollection(container, options) {
    container.replaceChildren();

    if (!state.tasks.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Henüz görev bulunmuyor.';
      container.append(empty);
      return;
    }

    state.tasks.forEach((task, index) => {
      const item = document.createElement('article');
      item.className = `task-item${task.completed ? ' completed' : ''}`;
      item.dataset.taskId = task.id;

      if (options.showCheckbox) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'task-checkbox';
        checkbox.checked = task.completed;
        checkbox.setAttribute('aria-label', `${task.title} görevini tamamlandı olarak işaretle`);
        item.append(checkbox);
      }

      const title = document.createElement('span');
      title.className = 'task-title';
      title.textContent = task.title;
      item.append(title);

      const actions = document.createElement('div');
      actions.className = 'task-actions';

      if (options.showOrderButtons) {
        actions.append(
          createActionButton('↑', 'move-up', `${task.title} görevini yukarı taşı`, index === 0),
          createActionButton('↓', 'move-down', `${task.title} görevini aşağı taşı`, index === state.tasks.length - 1)
        );
      }

      actions.append(
        createActionButton('Düzenle', 'edit', `${task.title} görevini düzenle`),
        createActionButton('Sil', 'delete', `${task.title} görevini sil`)
      );

      item.append(actions);
      container.append(item);
    });
  }

  function createActionButton(text, action, ariaLabel, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-button';
    button.dataset.action = action;
    button.textContent = text;
    button.setAttribute('aria-label', ariaLabel);
    button.disabled = disabled;
    return button;
  }

  function renderHistory() {
    elements.historyList.replaceChildren();
    const history = [...state.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);

    if (!history.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Henüz geçmiş kaydı bulunmuyor.';
      elements.historyList.append(empty);
      return;
    }

    history.forEach((entry) => {
      const item = document.createElement('article');
      item.className = 'history-item';

      const top = document.createElement('div');
      top.className = 'history-top';

      const date = document.createElement('span');
      date.className = 'history-date';
      date.textContent = formatDisplayDate(entry.date);

      const percent = document.createElement('span');
      percent.className = 'history-percent';
      percent.textContent = `%${entry.percentage}`;

      const meta = document.createElement('p');
      meta.className = 'history-meta';
      meta.textContent = `${entry.completedCount} / ${entry.totalCount} tamamlandı`;

      top.append(date, percent);
      item.append(top, meta);
      elements.historyList.append(item);
    });
  }

  function formatDisplayDate(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Intl.DateTimeFormat(DATE_LOCALE, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    }).format(new Date(year, month - 1, day));
  }

  function handleTodayTaskToggle(event) {
    if (!event.target.matches('.task-checkbox')) return;
    const item = event.target.closest('.task-item');
    const task = state.tasks.find((entry) => entry.id === item.dataset.taskId);
    if (!task) return;
    task.completed = event.target.checked;
    saveState();
    renderToday();
  }

  function handleAddTask(event) {
    event.preventDefault();
    const title = elements.taskTitle.value.trim();

    if (!title) {
      showToast('Boş görev eklenemez.');
      elements.taskTitle.focus();
      return;
    }

    if (hasDuplicateTitle(title)) {
      showToast('Aynı isimli görev zaten var.');
      elements.taskTitle.focus();
      return;
    }

    state.tasks.push({ id: createId(), title, completed: false, createdAt: new Date().toISOString() });
    saveState();
    elements.taskForm.reset();
    renderAll();
    showToast('Görev eklendi');
  }

  function handleTaskAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const item = button.closest('.task-item');
    const taskId = item?.dataset.taskId;
    if (!taskId) return;

    const actions = {
      edit: editTask,
      delete: deleteTask,
      'move-up': () => moveTask(taskId, -1),
      'move-down': () => moveTask(taskId, 1)
    };

    actions[button.dataset.action]?.(taskId);
  }

  function editTask(taskId) {
    const task = state.tasks.find((entry) => entry.id === taskId);
    if (!task) return;

    const nextTitle = window.prompt('Görev adını düzenle:', task.title);
    if (nextTitle === null) return;

    const title = nextTitle.trim();
    if (!title) {
      showToast('Görev adı boş olamaz.');
      return;
    }

    if (hasDuplicateTitle(title, taskId)) {
      showToast('Aynı isimli görev zaten var.');
      return;
    }

    task.title = title;
    saveState();
    renderAll();
    showToast('Görev güncellendi');
  }

  function deleteTask(taskId) {
    const task = state.tasks.find((entry) => entry.id === taskId);
    if (!task) return;
    if (!window.confirm(`“${task.title}” görevi silinsin mi?`)) return;

    state.tasks = state.tasks.filter((entry) => entry.id !== taskId);
    saveState();
    renderAll();
    showToast('Görev silindi');
  }

  function moveTask(taskId, offset) {
    const index = state.tasks.findIndex((entry) => entry.id === taskId);
    const nextIndex = index + offset;
    if (index < 0 || nextIndex < 0 || nextIndex >= state.tasks.length) return;

    [state.tasks[index], state.tasks[nextIndex]] = [state.tasks[nextIndex], state.tasks[index]];
    saveState();
    renderAll();
  }

  function hasDuplicateTitle(title, excludedId = '') {
    const normalized = title.toLocaleLowerCase(DATE_LOCALE);
    return state.tasks.some((task) => task.id !== excludedId && task.title.trim().toLocaleLowerCase(DATE_LOCALE) === normalized);
  }

  function switchView(viewName) {
    document.querySelectorAll('.view').forEach((view) => {
      const active = view.id === `view-${viewName}`;
      view.hidden = !active;
      view.classList.toggle('active', active);
    });

    document.querySelectorAll('.nav-button').forEach((button) => {
      button.classList.toggle('active', button.dataset.view === viewName);
    });
  }

  function handleThemeChange(event) {
    state.settings.theme = event.target.value;
    saveState();
    applyTheme(state.settings.theme);
  }

  function applyTheme(theme) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
    document.documentElement.dataset.theme = resolved;
    document.querySelector('meta[name="theme-color"]').setAttribute('content', resolved === 'dark' ? '#111111' : '#ffffff');
  }

  function syncThemeControls() {
    const input = document.querySelector(`input[name="theme"][value="${state.settings.theme}"]`);
    if (input) input.checked = true;
  }

  function exportData() {
    const content = JSON.stringify(state, null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `my-daily-life-backup-${getLocalDateKey()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Yedek oluşturuldu');
  }

  async function importData(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text());
      if (!isValidState(parsed)) throw new Error('Gerekli alanlar bulunamadı veya geçersiz.');
      if (!window.confirm('Mevcut veriler seçilen yedekle değiştirilsin mi?')) return;
      state = normalizeImportedState(parsed);
      processDailyReset();
      saveState();
      applyTheme(state.settings.theme);
      renderAll();
      showToast('Veriler içe aktarıldı');
    } catch (error) {
      console.error('İçe aktarma hatası:', error);
      showToast('Hatalı dosya');
    } finally {
      event.target.value = '';
    }
  }

  function normalizeImportedState(data) {
    return {
      version: 1,
      lastActiveDate: data.lastActiveDate,
      tasks: data.tasks.map((task) => ({
        id: String(task.id),
        title: String(task.title).trim(),
        completed: Boolean(task.completed),
        createdAt: String(task.createdAt)
      })),
      history: data.history.slice(0, 30).map((item) => ({
        date: item.date,
        completedCount: Number(item.completedCount),
        totalCount: Number(item.totalCount),
        percentage: Number(item.percentage)
      })),
      settings: { theme: data.settings.theme }
    };
  }

  function isValidState(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.version !== 1 || typeof data.lastActiveDate !== 'string') return false;
    if (!Array.isArray(data.tasks) || !Array.isArray(data.history)) return false;
    if (!data.settings || !['light', 'dark', 'system'].includes(data.settings.theme)) return false;

    const tasksValid = data.tasks.every((task) =>
      task && typeof task.id === 'string' && typeof task.title === 'string' && task.title.trim() &&
      typeof task.completed === 'boolean' && typeof task.createdAt === 'string'
    );

    const historyValid = data.history.every((item) =>
      item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
      Number.isFinite(Number(item.completedCount)) && Number.isFinite(Number(item.totalCount)) &&
      Number.isFinite(Number(item.percentage))
    );

    return tasksValid && historyValid;
  }

  function resetData() {
    if (!window.confirm('Tüm veriler silinsin ve uygulama başlangıç ayarlarına döndürülsün mü?')) return;
    state = createDefaultState();
    saveState();
    applyTheme('system');
    renderAll();
    switchView('today');
    showToast('Veriler sıfırlandı');
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add('show');
    toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 2200);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', async () => {
      try {
        await navigator.serviceWorker.register('./service-worker.js');
      } catch (error) {
        console.error('Service worker kaydı başarısız:', error);
        showToast('Offline kullanım etkinleştirilemedi.');
      }
    });
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.settings.theme === 'system') applyTheme('system');
  });
})();
