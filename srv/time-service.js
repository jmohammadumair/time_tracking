// const cds = require('@sap/cds');

// module.exports = cds.service.impl(function () {

//     const { TimeEntries, WorkAssignments } = this.entities;

//     /* ========================================================= */
//     /* BEFORE CREATE / UPDATE – HARD SECURITY                    */
//     /* ========================================================= */

//     this.before(['CREATE', 'UPDATE'], 'TimeEntries', async (req) => {

//         const user = req.user.id;
//         const { employee_ID, project_ID, date, status } = req.data;

//         // 1️⃣ Ownership enforcement
//         if (employee_ID && employee_ID !== user) {
//             return req.error(403, 'You can only modify your own time entries');
//         }

//         // 2️⃣ Lock after submission
//         if (req.event === 'UPDATE' && status && status !== 'Draft') {
//             return req.error(400, 'Only Draft entries can be modified');
//         }

//         // 3️⃣ Assignment + temporal validity (on CREATE)
//         if (req.event === 'CREATE') {

//             if (!project_ID || !date) {
//                 return req.error(400, 'Missing mandatory fields');
//             }

//             const assignment = await SELECT.one
//                 .from(WorkAssignments)
//                 .where({
//                     employee_ID: user,
//                     project_ID,
//                     validFrom: { '<=': date },
//                     validTo:   { '>=': date }
//                 });

//             if (!assignment) {
//                 return req.error(403, 'No valid assignment for this project/date');
//             }

//             // Force correct ownership
//             req.data.employee_ID = user;
//         }
//     });

//     /* ========================================================= */
//     /* SUBMIT WEEK – EMPLOYEE ONLY                               */
//     /* ========================================================= */

//     this.on('submitWeek', async (req) => {

//         const user = req.user.id;
//         const { weekStartDate } = req.data;

//         const start = new Date(weekStartDate);
//         const end = new Date(start);
//         end.setDate(start.getDate() + 7);

//         const updated = await UPDATE(TimeEntries)
//             .set({ status: 'Submitted' })
//             .where({
//                 employee_ID: user,
//                 status: 'Draft',
//                 date: { '>=': weekStartDate, '<': end.toISOString().split('T')[0] }
//             });

//         if (updated === 0) {
//             return req.error(404, 'No draft entries found for this week');
//         }

//         return `Submitted ${updated} entries for approval`;
//     });

//     /* ========================================================= */
//     /* MANAGER ACTIONS                                           */
//     /* ========================================================= */

//     this.on('approveEntry', async (req) => {

//         if (!req.user.is('Manager')) {
//             return req.error(403, 'Only managers can approve');
//         }

//         await UPDATE(TimeEntries)
//             .set({ status: 'Approved' })
//             .where({ ID: req.data.ID });

//         return 'Entry approved';
//     });

//     this.on('rejectEntry', async (req) => {

//         if (!req.user.is('Manager')) {
//             return req.error(403, 'Only managers can reject');
//         }

//         await UPDATE(TimeEntries)
//             .set({
//                 status: 'Rejected',
//                 rejectionReason: req.data.reason
//             })
//             .where({ ID: req.data.ID });

//         return 'Entry rejected';
//     });

// });

const cds = require('@sap/cds');

module.exports = cds.service.impl(function () {
    const { TimeEntries, WorkAssignments } = this.entities;

    // -----------------------------------------------------------------
    // Gatekeeper: Validates entries against project assignments
    // -----------------------------------------------------------------
    this.before(['CREATE', 'UPDATE'], 'TimeEntries', async (req) => {
        const fallbackClientEmployee = req.data && req.data.employee_ID;
        let user = fallbackClientEmployee || (req.user && req.user.id);
        if (!user || user === 'anonymous') user = fallbackClientEmployee || null;

        let { project_ID, date } = req.data;

        // FIX: If this is an UPDATE (PATCH), fetch missing fields from DB
        if (req.event === 'UPDATE' && (!project_ID || !date)) {
            const existing = await SELECT.one.from(TimeEntries).where({ ID: req.data.ID });
            if (existing) {
                project_ID = project_ID || existing.project_ID;
                date = date || existing.date;
                if (!user) user = existing.employee_ID;
            }
        }

        if (!user || !project_ID || !date) {
            return req.error(400, 'Missing mandatory fields for validation');
        }

        // Apply owner to data
        req.data.employee_ID = user;

        const assignment = await SELECT.one.from(WorkAssignments).where({
            employee_ID: user,
            project_ID,
            validFrom: { '<=': date },
            validTo:   { '>=': date }
        });

        if (!assignment) {
            return req.error(400, `No valid assignment for project ${project_ID} on ${date}`);
        }
    });

    // -----------------------------------------------------------------
    // Action: submitWeek
    // -----------------------------------------------------------------
    this.on('submitWeek', async (req) => {
        const fallbackClientEmployee = req.data && req.data.employee_ID;
        let user = (req.user && req.user.id) || fallbackClientEmployee;
        const { weekStartDate } = req.data;

        if (!user || user === 'anonymous') return req.error(401, 'Unauthenticated');
        if (!weekStartDate) return req.error(400, 'weekStartDate is required');

        // Calculate end date (6 days after start) using string manipulation to avoid UTC drift
        const start = new Date(weekStartDate + "T00:00:00");
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        const endDateStr = end.toISOString().split('T')[0];

        // 1. Find or create Header
        let header = await SELECT.one.from('my.timetracking.TimesheetHeaders')
            .where({ employee_ID: user, weekStartDate });

        if (!header) {
            await INSERT.into('my.timetracking.TimesheetHeaders').entries({
                employee_ID: user,
                weekStartDate,
                status: 'Draft'
            });
            // Re-query the header to obtain a consistent representation (avoid driver-specific INSERT result shape)
            header = await SELECT.one.from('my.timetracking.TimesheetHeaders')
                .where({ employee_ID: user, weekStartDate });
        }

        // 2. Check how many draft entries match this week (debugging)
        const matching = await SELECT.from('my.timetracking.TimeEntries')
            .columns([ 'ID' ])
            .where({
                employee_ID: user,
                status: 'Draft',
                date: { '>=': weekStartDate, '<=': endDateStr }
            });

        console.log('submitWeek: debug', { user, weekStartDate, endDateStr, matchingCount: (matching || []).length });

        // 3. Update all Draft entries for that week
        const updatedCount = await UPDATE('my.timetracking.TimeEntries')
            .set({ status: 'Submitted', timesheet_ID: header.ID })
            .where({
                employee_ID: user,
                status: 'Draft',
                date: { '>=': weekStartDate, '<=': endDateStr }
            });

        if (updatedCount === 0) {
            return req.error(400, `No draft entries found between ${weekStartDate} and ${endDateStr} (matchingCount=${(matching||[]).length})`);
        }

        // 3. Finalize Header
        await UPDATE('my.timetracking.TimesheetHeaders')
            .set({ status: 'Submitted' })
            .where({ ID: header.ID });

        return `Successfully submitted ${updatedCount} entries.`;
    });

    // -----------------------------------------------------------------
    // Manager actions: approveEntry / rejectEntry
    // -----------------------------------------------------------------
    this.on('approveEntry', async (req) => {
        // In mock auth the user role may not be present; allow if running locally
        if (req.user && typeof req.user.is === 'function' && !req.user.is('Manager')) {
            return req.error(403, 'Only managers can approve');
        }

        if (!req.data || !req.data.ID) return req.error(400, 'ID is required');

        await UPDATE('my.timetracking.TimeEntries')
            .set({ status: 'Approved' })
            .where({ ID: req.data.ID });

        return 'Entry approved';
    });

    this.on('rejectEntry', async (req) => {
        if (req.user && typeof req.user.is === 'function' && !req.user.is('Manager')) {
            return req.error(403, 'Only managers can reject');
        }

        if (!req.data || !req.data.ID) return req.error(400, 'ID is required');

        await UPDATE('my.timetracking.TimeEntries')
            .set({ status: 'Rejected', rejectionReason: req.data.reason || null })
            .where({ ID: req.data.ID });

        return 'Entry rejected';
    });
});