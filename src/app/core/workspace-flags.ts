export const workspaceFlags = {
  diary: true,
  audio: true,
  calendar: true,
  collections: true,
  quotations: true,
  assistant: true
};

export const workspaceTools = [
  { enabled: workspaceFlags.diary, path: '/dashboard/diary', label: 'Smart Diary',
    hint: 'Notes, tasks and voice', icon: 'M5 3h15v18H5z M3 8h4M3 16h4M10 8h6M10 12h6M10 16h3' },
  { enabled: workspaceFlags.calendar, path: '/dashboard/calendar', label: 'Calendar',
    hint: 'Events and collections', icon: 'M3 5h18v16H3z M7 3v4M17 3v4M3 10h18M8 15h2M14 15h2' },
  { enabled: workspaceFlags.quotations, path: '/dashboard/quotations', label: 'Quotation',
    hint: 'Create an estimate', icon: 'M5 3h10l4 4v14H5z M14 3v5h5M9 11h6M9 15h6M9 18h3' },
  { enabled: workspaceFlags.assistant, path: '/dashboard/assistant', label: 'Swarna AI',
    hint: 'Draft with text', icon: 'M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 2v6M16 5h6' }
].filter(tool => tool.enabled);
