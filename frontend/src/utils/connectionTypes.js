// How a connection reads from the other person's side (#112): if A is B's
// employer, B is A's employee; parent and child, guardian and ward likewise. Every other type
// (family, spouse, associate, …) reads
// the same both ways. Mirrors backend/utils/connectionTypes.js.
export const REVERSE_TYPE = {
  employer: 'employee', employee: 'employer', parent: 'child', child: 'parent', guardian: 'ward', ward: 'guardian',
};

export const reverseConnectionType = (type) => REVERSE_TYPE[type] || type || 'other';
