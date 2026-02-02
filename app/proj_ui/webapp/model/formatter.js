sap.ui.define([], function () {
    "use strict";

    return {

        /* ================= EDITABILITY ================= */

        isEditable: function (sStatus) {
            return !sStatus ||
                sStatus === "Draft" ||
                sStatus === "Saved" ||
                sStatus === "Pending";
        },

        isDayEditable: function (sStatus, bValidDate) {
            if (!bValidDate) {
                return false;
            }
            return sStatus !== "Submitted" && sStatus !== "Approved";
        },

        /* ================= STATUS ================= */

        statusText: function (sStatus) {
            return sStatus || "Draft";
        },

        statusState: function (sStatus) {
            switch (sStatus) {
                case "Submitted": return "Warning";
                case "Approved": return "Success";
                case "Rejected": return "Error";
                default: return "Information";
            }
        }
    };
});
