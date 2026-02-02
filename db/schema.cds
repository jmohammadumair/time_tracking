namespace my.timetracking;

using { managed, cuid } from '@sap/cds/common';

// 1.1 Temporal Assignment Schema
entity WorkAssignments : managed {
    key ID          : UUID;
    employee_ID     : String @assert.integrity; 
    project_ID      : String @assert.integrity;
    projectName     : String; // For UI display purposes
    validFrom       : Date;
    validTo         : Date;
}

entity TimesheetHeaders : cuid, managed {
    employee_ID   : String;
    weekStartDate : Date;
    status        : String enum { Draft; Submitted; Approved; Rejected; } default 'Draft';
}


// 1.2 Time Entry Model (Employee POV)
entity TimeEntries : cuid, managed {
    date            : Date;
    duration        : Decimal(5, 2);
    startTime       : Time;
    endTime         : Time;
    status          : String enum { Draft; Submitted; Approved; Rejected; } default 'Draft';
    rejectionReason : String;
    
    // Foreign Keys
    employee_ID     : String;
    project_ID      : String;

    timesheet       : Association to TimesheetHeaders;
}

// Optimization Index for Validity Checks
annotate WorkAssignments with @(
    index: [
        { on: [employee_ID, validFrom, validTo] }
    ]
);

