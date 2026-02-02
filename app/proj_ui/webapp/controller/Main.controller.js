sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "projui/model/formatter"
], function (Controller, JSONModel, MessageToast, MessageBox, Filter, FilterOperator, formatter) {
    "use strict";

    return Controller.extend("projui.controller.Main", {

        formatter: formatter,

        /* ================= INIT ================= */

        onInit: function () {
            const oUiModel = new JSONModel({
                currentMonth: new Date("2026-01-01"),
                currentUser: "umair@example.com",
                currentWeekIndex: 0,
                weekLabel: "",
                dayLabels: [],
                weekDates: [],
                rows: []
            });

            this.getView().setModel(oUiModel, "ui");
            this._workAssignments = null; // cache for assignments keyed by project_ID
            this._refreshWeek();
        },

        /* ================= CALENDAR ================= */

        _getWeeksInMonth: function () {
            const d = this.getView().getModel("ui").getProperty("/currentMonth");
            const year = d.getFullYear();
            const month = d.getMonth();

            const first = new Date(year, month, 1);
            const last = new Date(year, month + 1, 0);

            const start = new Date(first);
            start.setDate(start.getDate() - ((start.getDay() + 6) % 7));

            const weeks = [];
            let cursor = new Date(start);

            while (cursor <= last) {
                const s = new Date(cursor);
                const e = new Date(cursor);
                e.setDate(s.getDate() + 6);
                weeks.push({ start: s, end: e });
                cursor.setDate(cursor.getDate() + 7);
            }
            return weeks;
        },

        _refreshWeek: async function () {
            const oUiModel = this.getView().getModel("ui");
            oUiModel.setProperty("/rows", []);
            const weeks = this._getWeeksInMonth();
            const iWeek = oUiModel.getProperty("/currentWeekIndex");
            const week = weeks[iWeek];
            const month = oUiModel.getProperty("/currentMonth").getMonth();

            const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
            const labels = [];
            const dates = [];

            for (let i = 0; i < 7; i++) {
                const d = new Date(week.start);
                d.setDate(d.getDate() + i);
                dates.push(d);
                labels.push(
                    d.getMonth() === month
                        ? `${days[i]} (${d.getDate()}/${d.getMonth()+1})`
                        : `${days[i]} (-)`
                );
            }

            oUiModel.setProperty("/weekDates", dates);
            oUiModel.setProperty("/dayLabels", labels);
            oUiModel.setProperty(
                "/weekLabel",
                `${week.start.toLocaleDateString()} – ${week.end.toLocaleDateString()}`
            );

            await this._ensureWorkAssignmentsCache();
            await this._loadWeekFromBackend();
        },

        /* ================= BACKEND SYNC ================= */

_loadWeekFromBackend: async function () {
    const oModel = this.getOwnerComponent().getModel(); 
    if (!oModel) {
        return; // Exit if model isn't ready to prevent crash
    }

    const oUiModel = this.getView().getModel("ui");
    const dates = oUiModel.getProperty("/weekDates");

    const start = dates[0].toISOString().split("T")[0];
    const end = dates[6].toISOString().split("T")[0];

    // Fetch entries from backend for this specific date range
    // Use Filter objects to query the date range (inclusive)
    const aFilters = [new Filter("date", FilterOperator.BT, start, end)];
    const oList = oModel.bindList("/TimeEntries", null, null, aFilters);
    const contexts = await oList.requestContexts();
    const entries = contexts.map(c => c.getObject());

    const map = {};
    const dayKeys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

    entries.forEach(e => {
        if (!map[e.project_ID]) {
            map[e.project_ID] = {
                project_ID: e.project_ID,
                status: e.status,
                mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0,
                _entryIds: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null }
            };
        }
        
        // Find which day of the week this entry belongs to
        const entryDateStr = e.date;
        const dayIndex = dates.findIndex(d => d.toISOString().split("T")[0] === entryDateStr);
        if (dayIndex !== -1) {
            map[e.project_ID][dayKeys[dayIndex]] = e.duration;
            if (e.ID) {
                map[e.project_ID]._entryIds[dayKeys[dayIndex]] = e.ID;
            }
        }
    });

    // If no data exists for this week, show one empty row for the user to start
    let aNewRows = Object.values(map).length ? Object.values(map) : 
        [{ project_ID: "", status: "Draft", mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0, _entryIds: { mon:null,tue:null,wed:null,thu:null,fri:null,sat:null,sun:null } }];

    // compute dayValid flags per row based on assignment validity
    const weekDates = dates;
    aNewRows = aNewRows.map(row => {
        row.dayValid = this._computeDayValidForProject(row.project_ID, weekDates);
        return row;
    });

    oUiModel.setProperty("/rows", aNewRows);
},

        /* ================= ASSIGNMENT HELPERS ================= */

        _ensureWorkAssignmentsCache: async function () {
            if (this._workAssignments) return;
            const oModel = this.getOwnerComponent().getModel();
            if (!oModel) return;

            const oList = oModel.bindList("/WorkAssignments");
            const contexts = await oList.requestContexts();
            const entries = contexts.map(c => c.getObject());

            this._workAssignments = {};
            entries.forEach(a => {
                // store validFrom/validTo as Date strings (normalize later)
                this._workAssignments[a.project_ID] = {
                    validFrom: a.validFrom || null,
                    validTo: a.validTo || null
                };
            });
        },

        _computeDayValidForProject: function (sProjectId, aDates) {
            const valid = [false,false,false,false,false,false,false];
            if (!sProjectId) return valid;
            if (!this._workAssignments) return valid;
            const a = this._workAssignments[sProjectId];
            if (!a) return valid;

            for (let i = 0; i < aDates.length; i++) {
                const d = new Date(aDates[i]);
                const time = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
                const from = a.validFrom ? new Date(a.validFrom).setHours(0,0,0,0) : null;
                const to = a.validTo ? new Date(a.validTo).setHours(0,0,0,0) : null;

                if ((from === null || time >= from) && (to === null || time <= to)) {
                    valid[i] = true;
                }
            }
            return valid;
        },

        /* ================= NAV ================= */

        onNextWeek: function () {
            const oUiModel = this.getView().getModel("ui");
            oUiModel.setProperty("/currentWeekIndex", oUiModel.getProperty("/currentWeekIndex") + 1);
            this._refreshWeek();
        },

        onPreviousWeek: function () {
            const oUiModel = this.getView().getModel("ui");
            oUiModel.setProperty("/currentWeekIndex", Math.max(0, oUiModel.getProperty("/currentWeekIndex") - 1));
            this._refreshWeek();
        },

        /* ================= ROW OPS ================= */

        onAddRow: function () {
            const oUiModel = this.getView().getModel("ui");
            const rows = oUiModel.getProperty("/rows");
            rows.push({ project_ID:"", status:"Draft", mon:0,tue:0,wed:0,thu:0,fri:0,sat:0,sun:0, _entryIds: { mon:null,tue:null,wed:null,thu:null,fri:null,sat:null,sun:null }, dayValid: [false,false,false,false,false,false,false] });
            oUiModel.setProperty("/rows", rows);
        },

        onProjectChange: function (oEvent) {
            const sKey = oEvent.getParameter("selectedItem") ? oEvent.getParameter("selectedItem").getKey() : oEvent.getSource().getSelectedKey();
            const oCtx = oEvent.getSource().getBindingContext("ui");
            if (!oCtx) return;
            const iIdx = parseInt(oCtx.getPath().split("/")[2], 10);
            const oUiModel = this.getView().getModel("ui");
            const aDates = oUiModel.getProperty("/weekDates");

            const aDayValid = this._computeDayValidForProject(sKey, aDates);
            oUiModel.setProperty(`/rows/${iIdx}/dayValid`, aDayValid);
        },

        onDeleteRow: function (e) {
            const oUiModel = this.getView().getModel("ui");
            const rows = oUiModel.getProperty("/rows");
            const idx = e.getSource().getBindingContext("ui").getPath().split("/")[2];
            rows.splice(idx, 1);
            oUiModel.setProperty("/rows", rows);
        },

/* ================= SAVE / SUBMIT ================= */

onSave: async function () {
    await this._persistEntries("Draft");
},

        onSubmit: async function () {
    // 1️⃣ Save current week first
    await this._persistEntries("Draft");

    const oModel = this.getOwnerComponent().getModel();
    const oUiModel = this.getView().getModel("ui");

    const weekDates = oUiModel.getProperty("/weekDates");
    if (!weekDates || weekDates.length !== 7) {
        MessageBox.error("Week context missing");
        return;
    }

    const weekStartDate = weekDates[0].toISOString().split("T")[0];

    try {
        // 2️⃣ Call CAP action via OData model (support multiple model APIs)
        const sEmployee = oUiModel.getProperty("/currentUser");
        const oServiceModel = this.getView().getModel() || this.getOwnerComponent().getModel();

        const callSubmit = () => new Promise((resolve, reject) => {
            // Preferred: OData V4 model with callFunction
            if (oServiceModel && typeof oServiceModel.callFunction === 'function') {
                oServiceModel.callFunction('/submitWeek', {
                    method: 'POST',
                    urlParameters: { employee_ID: sEmployee, weekStartDate },
                    success: () => resolve(),
                    error: (err) => reject(err)
                });
                return;
            }

            // Alternative: bindContext(...).execute()
            try {
                if (oServiceModel && typeof oServiceModel.bindContext === 'function') {
                    const ctx = oServiceModel.bindContext('/submitWeek(...)');
                    if (ctx && typeof ctx.execute === 'function') {
                        ctx.execute({ employee_ID: sEmployee, weekStartDate }).then(resolve).catch(reject);
                        return;
                    }
                }
            } catch (e) {
                // fall through to fetch fallback
            }

            // Fallback: plain HTTP POST to the OData action endpoint
            fetch('/odata/v4/time-tracking/submitWeek', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ employee_ID: sEmployee, weekStartDate })
            }).then(async (res) => {
                if (res.ok) return resolve();
                const body = await res.text();
                reject(new Error(body || res.statusText));
            }).catch(reject);
        });

        await callSubmit();

        MessageToast.show('Week submitted successfully');
        await this._loadWeekFromBackend();
    } catch (e) {
        const msg = (e && e.message) || (e && e.error && e.error.message) || 'Submit failed';
        MessageBox.error(msg);
    }
},



_persistEntries: async function (sTargetStatus) {
    const oDataModel = this.getOwnerComponent().getModel();
    const oUiModel = this.getView().getModel("ui");
    const aRows = oUiModel.getProperty("/rows");
    const aDates = oUiModel.getProperty("/weekDates");
    const dayKeys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

    // 1. OData V4 uses $direct or a named group from manifest. 
    // Ensure "myGroupId" is defined in your manifest settings or use '$auto'
    const sGroupId = "timeUpdateGroup"; 

    try {
        for (let row of aRows) {
            if (!row.project_ID) continue;
            const aValid = row.dayValid || [false, false, false, false, false, false, false];
            const entryIds = row._entryIds || {};

            for (let i = 0; i < 7; i++) {
                const val = parseFloat(row[dayKeys[i]]);
                const sDate = aDates[i].toISOString().split("T")[0];
                const sExistingId = entryIds[dayKeys[i]];

                if (sExistingId) {
                    // --- UPDATE EXISTING ---
                    if (val > 0 && aValid[i]) {
                        const oContext = oDataModel.bindContext(`/TimeEntries(ID=${sExistingId})`).getBoundContext();
                        oContext.setProperty("duration", val, sGroupId);
                        oContext.setProperty("status", sTargetStatus, sGroupId);
                    } 
                    // --- DELETE IF ZERO ---
                    else if (val === 0 || !aValid[i]) {
                        const oContext = oDataModel.bindContext(`/TimeEntries(ID=${sExistingId})`).getBoundContext();
                        await oContext.delete(sGroupId);
                    }
                } else {
                    // --- CREATE NEW ---
                    if (val > 0 && aValid[i]) {
                        const oListBinding = oDataModel.bindList("/TimeEntries", null, null, null, { $$updateGroupId: sGroupId });
                        oListBinding.create({
                            employee_ID: oUiModel.getProperty('/currentUser'),
                            project_ID: row.project_ID,
                            date: sDate,
                            duration: val,
                            status: sTargetStatus
                        });
                    }
                }
            }
        }

        // 2. Submit the batch
        await oDataModel.submitBatch(sGroupId);
        sap.m.MessageToast.show("Timesheet synchronized.");
        await this._loadWeekFromBackend();

    } catch (oError) {
        // 3. Handle backend "Gatekeeper" 400 errors
        oDataModel.resetChanges(sGroupId);
        sap.m.MessageBox.error("Save failed: " + (oError.message || "Date outside assignment range."));
    }
},
        onOpenManagerDashboard: function () {
            this.getOwnerComponent().getRouter().navTo("RouteManager");
        }

    });
});
