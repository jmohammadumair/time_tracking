sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/m/MessageBox"
], function (Controller, MessageToast, MessageBox) {
    "use strict";

    return Controller.extend("projui.controller.ManagerDashboard", {

        onApprove: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const sID = oContext.getProperty("ID");
            const oModel = this.getView().getModel() || this.getOwnerComponent().getModel();

            const callAction = () => new Promise((resolve, reject) => {
                if (oModel && typeof oModel.callFunction === 'function') {
                    oModel.callFunction('/approveEntry', {
                        method: 'POST',
                        urlParameters: { ID: sID },
                        success: () => resolve(),
                        error: (err) => reject(err)
                    });
                    return;
                }

                try {
                    if (oModel && typeof oModel.bindContext === 'function') {
                        const ctx = oModel.bindContext('/approveEntry(...)');
                        if (ctx && typeof ctx.execute === 'function') {
                            ctx.execute({ ID: sID }).then(resolve).catch(reject);
                            return;
                        }
                    }
                } catch (e) {}

                fetch('/odata/v4/time-tracking/approveEntry', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ID: sID })
                }).then(async (res) => {
                    if (res.ok) return resolve();
                    const body = await res.text();
                    reject(new Error(body || res.statusText));
                }).catch(reject);
            });

            callAction().then(() => {
                MessageToast.show('Entry approved');
                if (oModel && typeof oModel.refresh === 'function') oModel.refresh();
            }).catch(() => {
                MessageBox.error('Approval failed');
            });
        },

        onReject: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const sID = oContext.getProperty("ID");
            const oModel = this.getView().getModel() || this.getOwnerComponent().getModel();

            // Use MessageBox.prompt where available, otherwise fallback to window.prompt
            const askReason = () => {
                if (MessageBox && typeof MessageBox.prompt === 'function') {
                    return new Promise((resolve) => {
                        MessageBox.prompt('Enter rejection reason', {
                            title: 'Reject Entry',
                            actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                            onClose: (sAction, sValue) => {
                                if (sAction !== MessageBox.Action.OK) return resolve(null);
                                resolve(sValue && sValue.trim());
                            }
                        });
                    });
                }
                // fallback
                const val = window.prompt('Enter rejection reason');
                return Promise.resolve(val && val.trim());
            };

            askReason().then((sReason) => {
                if (!sReason) return;

                const callReject = () => new Promise((resolve, reject) => {
                    if (oModel && typeof oModel.callFunction === 'function') {
                        oModel.callFunction('/rejectEntry', {
                            method: 'POST',
                            urlParameters: { ID: sID, reason: sReason },
                            success: () => resolve(),
                            error: (err) => reject(err)
                        });
                        return;
                    }

                    try {
                        if (oModel && typeof oModel.bindContext === 'function') {
                            const ctx = oModel.bindContext('/rejectEntry(...)');
                            if (ctx && typeof ctx.execute === 'function') {
                                ctx.execute({ ID: sID, reason: sReason }).then(resolve).catch(reject);
                                return;
                            }
                        }
                    } catch (e) {}

                    fetch('/odata/v4/time-tracking/rejectEntry', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ID: sID, reason: sReason })
                    }).then(async (res) => {
                        if (res.ok) return resolve();
                        const body = await res.text();
                        reject(new Error(body || res.statusText));
                    }).catch(reject);
                });

                callReject().then(() => {
                    MessageToast.show('Entry rejected');
                    if (oModel && typeof oModel.refresh === 'function') oModel.refresh();
                }).catch(() => {
                    MessageBox.error('Rejection failed');
                });
            });
        },
        onNavBack: function () {
    const oRouter = this.getOwnerComponent().getRouter();
    oRouter.navTo("RouteMain");
},


    });
});
