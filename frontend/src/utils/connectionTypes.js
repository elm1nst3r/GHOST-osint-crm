// How a connection reads from the other person's side (#112): if A is B's
// employer, B is A's employee; parent and child likewise. Every other type
// (family, spouse, associate, …) reads
// the same both ways. Mirrors backend/utils/connectionTypes.js.
export const REVERSE_TYPE = { employer: 'employee', employee: 'employer', parent: 'child', child: 'parent' };

export const reverseConnectionType = (type) => REVERSE_TYPE[type] || type || 'other';
