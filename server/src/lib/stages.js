// Every allowed move, and who may make it. Anything not listed is rejected.
const MOVES = {
  draft: { checking: ['customer'] },
  needs_fix: { checking: ['customer'] },
  checking: { needs_fix: ['system', 'staff', 'admin'], ready: ['staff', 'admin'] },
  ready: { submitted: ['staff', 'admin'], needs_fix: ['staff', 'admin'] },
  submitted: { completed: ['staff', 'admin'], needs_fix: ['staff', 'admin'] },
  completed: {},
};

export const canMove = (from, to, role) => MOVES[from]?.[to]?.includes(role) ?? false;
export const nextStages = (from, role) => Object.keys(MOVES[from] ?? {}).filter((to) => canMove(from, to, role));
export const canUpload = (status) => status === 'draft' || status === 'needs_fix';
