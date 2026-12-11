// Backend endpoints, built on a client from createApiClient (src/api/client.js).
// Kept free of Firebase imports so they can be tested with a stubbed client.

export const AI_UNAVAILABLE_MESSAGE =
  'AI evaluation unavailable — submission received successfully. The work has been ' +
  'delivered to the lecturer; automated writing analysis could not be generated at this time.';

// ── Fallback report when the check service / AI evaluation is unavailable ──
// No score is produced (spec: "no score, message only"). Submission still completes,
// and the lecturer sees the unavailable message. Plagiarism can't run client-side,
// so it's reported as unknown (0) and the lecturer reviews manually.
export function buildUnavailableReport({ userId, fileId, groupId, fileName, studentName, difficulty = 1, versions = [], pasteEvents = [] }) {
  const largePasteCount = pasteEvents.filter((p) => p.changeType === 'paste-large').length;
  return {
    id: `report-${Date.now()}`,
    createdAt: new Date().toISOString(),
    meta: { userId, fileId, groupId, fileName, studentName, difficulty, versionCount: versions.length, pasteEventCount: pasteEvents.length, largePasteCount },
    scores: {},
    flaggedContent: [],
    feedback: {
      strengths: [],
      weaknesses: [],
      summary: AI_UNAVAILABLE_MESSAGE,
      pasteReview: pasteEvents.length > 0 ? `${pasteEvents.length} paste/edit event(s) logged.` : 'No paste events flagged.',
    },
    audit: { versionCount: versions.length, pasteEventCount: pasteEvents.length, largePasteCount, difficulty },
    recommendation: 'Manual review',
    suggestedGrade: null,
    status: 'completed',
    aiEvaluation: 'unavailable',
    aiUnavailableMessage: AI_UNAVAILABLE_MESSAGE,
  };
}

const seg = encodeURIComponent;

export function createApi(client, { warn = () => {} } = {}) {
  return {
    /** Give a new, verified account its role. The server decides. Returns { role, collegeId, collegeName }. */
    setupAccount: () => client.request('/api/auth/setup', { method: 'POST', body: {} }),

    /** The signed-in user as the backend sees them: { uid, email, role, collegeId, invite }. */
    getMe: () => client.request('/api/auth/me'),

    /** Accept a college admin's lecturer invitation (getMe().invite). */
    acceptInvite: () => client.request('/api/auth/accept-invite', { method: 'POST', body: {} }),

    /** A workspace of your own. deadline is an ISO string or null. Free accounts have a limit. */
    createWorkspace: ({ name, deadline = null }) => client.request('/api/workspaces', { method: 'POST', body: { name, deadline } }),

    // Classes (1IT, 4EE) and modules: backend/src/courses/routes.js.
    listClasses: async () => (await client.request('/api/classes')).classes,
    createClass: (body) => client.request('/api/classes', { method: 'POST', body }),
    /** Any code: { kind: 'class', ...class } once joined, or { kind: 'assignment', ...assignment, groups }. */
    useCode: (code) => client.request('/api/join', { method: 'POST', body: { code } }),
    updateClass: (id, body) => client.request(`/api/classes/${seg(id)}`, { method: 'PATCH', body }),
    deleteClass: (id) => client.request(`/api/classes/${seg(id)}`, { method: 'DELETE' }),
    listClassMembers: async (id) => (await client.request(`/api/classes/${seg(id)}/members`)).members,
    removeClassMember: (id, uid) => client.request(`/api/classes/${seg(id)}/members/${seg(uid)}`, { method: 'DELETE' }),
    listMyCourses: async () => (await client.request('/api/courses')).courses,
    createCourse: (body) => client.request('/api/courses', { method: 'POST', body }),
    getCourse: (id) => client.request(`/api/courses/${seg(id)}`),
    postAnnouncement: (id, body) => client.request(`/api/courses/${seg(id)}/announcements`, { method: 'POST', body }),
    createAssignment: (id, body) => client.request(`/api/courses/${seg(id)}/assignments`, { method: 'POST', body }),
    updateAssignment: (id, body) => client.request(`/api/assignments/${seg(id)}`, { method: 'PATCH', body }),
    addGroup: (assignmentId) => client.request(`/api/assignments/${seg(assignmentId)}/groups`, { method: 'POST', body: {} }),
    joinGroup: (assignmentId, body) => client.request(`/api/assignments/${seg(assignmentId)}/join`, { method: 'POST', body }),
    moveStudent: (assignmentId, uid, groupId) =>
      client.request(`/api/assignments/${seg(assignmentId)}/students/${seg(uid)}`, { method: 'PUT', body: { groupId } }),

    /** Lecturer: give one group a new deadline (step 4.6). deadline is an ISO string. */
    grantExtension: (groupId, { deadline, reason }) =>
      client.request(`/api/groups/${encodeURIComponent(groupId)}/extension`, { method: 'POST', body: { deadline, reason } }),

    /**
     * superAdmin: set someone else's role. They are signed out and must sign in again.
     * A collegeAdmin needs a collegeId; the reason goes to the audit log.
     */
    setUserRole: (uid, role, { collegeId, reason } = {}) =>
      client.request(`/api/admin/users/${encodeURIComponent(uid)}/role`, {
        method: 'POST',
        body: { role, ...(collegeId ? { collegeId } : {}), ...(reason ? { reason } : {}) },
      }),

    // ── superAdmin: billing (backend/src/billing/routes.js). Each writes an audit log entry. ──
    approvePayment: (paymentId) => client.request(`/api/billing/payments/${encodeURIComponent(paymentId)}/approve`, { method: 'POST', body: {} }),
    rejectPayment: (paymentId, reason) =>
      client.request(`/api/billing/payments/${encodeURIComponent(paymentId)}/reject`, { method: 'POST', body: { reason } }),
    grantSubscription: ({ collegeId, planId, days, reason }) =>
      client.request('/api/billing/subscriptions/grant', { method: 'POST', body: { collegeId, planId, days, reason } }),
    extendSubscription: (collegeId, reason) =>
      client.request(`/api/billing/subscriptions/${encodeURIComponent(collegeId)}/extend`, { method: 'POST', body: reason ? { reason } : {} }),
    revokeSubscription: (collegeId, reason) =>
      client.request(`/api/billing/subscriptions/${encodeURIComponent(collegeId)}/revoke`, { method: 'POST', body: { reason } }),
    createPlan: (plan) => client.request('/api/billing/plans', { method: 'POST', body: plan }),
    updatePlan: (planId, plan) => client.request(`/api/billing/plans/${encodeURIComponent(planId)}`, { method: 'PUT', body: plan }),
    savePaymentSettings: (settings) => client.request('/api/billing/settings', { method: 'PUT', body: settings }),
    addCollege: ({ name, type, emailDomain }) => client.request('/api/billing/colleges', { method: 'POST', body: { name, type, emailDomain } }),
    appointCollegeAdmin: (collegeId, { email, reason }) =>
      client.request(`/api/billing/colleges/${encodeURIComponent(collegeId)}/admins`, { method: 'POST', body: { email, reason } }),
    setUserSuspended: (uid, { suspended, reason }) =>
      client.request(`/api/billing/users/${encodeURIComponent(uid)}/suspension`, { method: 'POST', body: { suspended, reason } }),

    // ── collegeAdmin: their own college (the server takes the college from the token) ──
    getCollegeOverview: () => client.request('/api/college/overview'),
    getCollegeLecturers: () => client.request('/api/college/lecturers'),
    inviteLecturer: (email) => client.request('/api/college/invites', { method: 'POST', body: { email } }),
    withdrawInvite: (email) => client.request(`/api/college/invites/${encodeURIComponent(email)}`, { method: 'DELETE' }),
    removeLecturer: (uid) => client.request(`/api/college/lecturers/${encodeURIComponent(uid)}`, { method: 'DELETE' }),
    assignSeat: (uid) => client.request(`/api/college/seats/${encodeURIComponent(uid)}`, { method: 'PUT' }),
    removeSeat: (uid) => client.request(`/api/college/seats/${encodeURIComponent(uid)}`, { method: 'DELETE' }),
    getCollegeCourses: () => client.request('/api/college/courses'),
    getCollegeUsage: (month) => client.request(`/api/college/usage${month ? `?month=${encodeURIComponent(month)}` : ''}`),
    submitPayment: (payment) => client.request('/api/college/payments', { method: 'POST', body: payment }),

    /** superAdmin, behind licensing_enabled: { colleges } with each one's current licence. */
    listColleges: () => client.request('/api/admin/colleges'),
    createCollege: ({ name, slug }) => client.request('/api/admin/colleges', { method: 'POST', body: { name, slug } }),
    addLicence: (collegeId, licence) =>
      client.request(`/api/admin/colleges/${encodeURIComponent(collegeId)}/licences`, { method: 'POST', body: licence }),

    async submitForCheck(payload) {
      try {
        return await client.request('/api/check', { method: 'POST', body: payload });
      } catch (err) {
        // ANY failure (backend unreachable, OpenAI quota exceeded, API/server error)
        // must NOT block submission. Return an "AI evaluation unavailable" report so the
        // submission still completes and the lecturer sees the fallback message.
        warn('[api] Check failed, submitting with AI evaluation unavailable:', err.message);
        return {
          report: buildUnavailableReport(payload),
          extraction: {
            text: payload.text || '',
            html: payload.html || '',
            wordCount: (payload.text || '').split(/\s+/).filter(Boolean).length,
          },
        };
      }
    },

    /** The only call without an Authorization header. */
    healthCheck: () => client.request('/api/health', { auth: false }),
  };
}
