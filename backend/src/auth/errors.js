// JSON error bodies from docs/auth-contract.md section 4: `error` for people, `code` for programs.
const MESSAGES = {
  NO_TOKEN: 'Please sign in first.',
  TOKEN_INVALID: 'Your sign-in could not be verified. Please sign in again.',
  TOKEN_EXPIRED: 'Your session has expired. Please sign in again.',
  TOKEN_REVOKED: 'Your role was changed. Please sign in again.',
  NO_ROLE: 'Your account is not set up yet. Open Peerlytics and sign in again.',
  FORBIDDEN: 'You do not have permission to do this.',
  INVALID_BODY: 'The request is not valid.',
  EMAIL_NOT_VERIFIED: 'Verify your email address first.',
  ROLE_ALREADY_SET: 'Your role is already set. Ask an administrator to change it.',
  CANNOT_CHANGE_OWN_ROLE: 'You cannot change your own role.',
  USER_NOT_FOUND: 'That user does not exist.',
  AUTH_UNAVAILABLE: 'Sign-in checks are not configured on the server.',
  NOT_FOUND: 'Not found.',
  FEATURE_DISABLED: 'This feature is not turned on.',
  DATABASE_UNAVAILABLE: 'The database is not available.',
  SLUG_TAKEN: 'Another college already uses that short name.',
  SUPERADMIN_LOCKED: 'A superAdmin can only be changed by the server administrator, not from the app.',
  CANNOT_SUSPEND_SELF: 'You cannot suspend your own account.',
  NO_COLLEGE: 'Your account is not linked to a college yet. Ask a superAdmin to set your college.',
  COLLEGE_NOT_FOUND: 'That college does not exist.',
  PLAN_NOT_FOUND: 'That plan does not exist or is hidden.',
  ALREADY_REVIEWED: 'This payment was already approved or rejected.',
  REVOKED: 'This subscription was revoked.',
  INVITE_NOT_FOUND: 'There is no open invitation for your email address.',
  AT_ANOTHER_COLLEGE: 'That person is already a lecturer at another institution.',
  INVITED_ELSEWHERE: 'Another institution has already invited that address.',
  ALREADY_LECTURER: 'That person is already a lecturer at your institution.',
  IS_ADMIN: 'That address belongs to an administrator.',
  FREE_LIMIT: 'A free account can have 2 workspaces. Delete one to make another.',
  DOMAIN_TAKEN: 'Another institution already uses that email domain.',
  WRONG_DOMAIN: "That address isn't at your college's email domain.",
  LECTURER_NOT_FOUND: 'That lecturer does not exist.',
  NOT_AT_COLLEGE: 'That lecturer is not at your college.',
  ALREADY_ASSIGNED: 'That lecturer already has a seat.',
  NO_ACTIVE_PLAN: 'Your college has no active plan. Renew it first.',
  NO_FREE_SEATS: 'All seats are in use. Remove a seat or buy more.',
  AMOUNT_MISMATCH: "The amount doesn't match the plan's price.",
  DATE_IN_FUTURE: 'The payment date cannot be in the future.',
  BAD_SCREENSHOT: 'The screenshot upload is not valid. Upload it again.',
  PAYMENT_PENDING: 'A payment is already waiting to be checked.',
  CLASS_NOT_FOUND: 'That class does not exist, or you are not a lecturer in it.',
  CLASS_NAME_TAKEN: 'That class already exists. Ask its lecturer for the lecturer code and join it.',
  CLASS_NOT_EMPTY: 'This class has members or modules, so it cannot be deleted.',
  CLASS_OWNER_STAYS: 'The lecturer who made the class cannot be removed from it.',
  TEACHES_MODULES: 'This lecturer teaches modules in the class, so they cannot leave it.',
  JOIN_CODE_INVALID: 'That code is not right. Students and lecturers have different codes.',
  JOINING_CLOSED: 'Joining this class is turned off. Ask your lecturer.',
  ALREADY_IN_CLASS: 'You are already in a class. A student can be in one class only; ask your lecturer to remove you first.',
  TOO_MANY_TRIES: 'Too many tries. Wait a minute and try again.',
  MEMBER_NOT_FOUND: 'That person is not in this class.',
  COURSE_NOT_FOUND: 'That module does not exist, or you do not have access to it.',
  ASSIGNMENT_NOT_FOUND: 'That assignment does not exist, or you do not have access to it.',
  DEADLINE_IN_PAST: 'The deadline must be in the future.',
  DEADLINE_PASSED: 'The deadline has passed, so new groups cannot be made.',
  NOT_IN_CLASS: 'Everyone in the group must be a student in this class.',
  ALREADY_IN_GROUP: 'Someone you chose is already in a group for this assignment.',
  GROUP_NAME_TAKEN: 'Another group for this assignment already has that name.',
  DUPLICATE_JOURNAL: 'That journal number was already sent.',
};

export function sendError(res, status, code, details) {
  const body = { error: MESSAGES[code] || 'Request failed.', code };
  if (details) body.details = details;
  return res.status(status).json(body);
}

/** Zod issues as [{ path, message }], without echoing the submitted values. */
export function zodDetails(zodError) {
  return zodError.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}
