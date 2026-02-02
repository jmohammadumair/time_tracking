// using { my.timetracking as my } from '../db/schema';

// service TimeTrackingService {

//     @requires: 'Employee'
//     entity TimeEntries as projection on my.TimeEntries;

//     @requires: 'Employee'
//     entity WorkAssignments as projection on my.WorkAssignments;

//     @requires: 'Employee'
//     action submitWeek(weekStartDate: Date) returns String;

//     @requires: 'Manager'
//     action approveEntry(ID: UUID) returns String;

//     @requires: 'Manager'
//     action rejectEntry(ID: UUID, reason: String) returns String;
// }


using { my.timetracking as my } from '../db/schema';

service TimeTrackingService {
    // Employees will use this to CRUD their entries
    entity TimeEntries as projection on my.TimeEntries;

    // Employees can see which projects they are assigned to
    entity WorkAssignments as projection on my.WorkAssignments;

    action submitWeek(employee_ID: String, weekStartDate: Date) returns String;

    // Submit an entire calendar month for the employee
    action submitMonth(employee_ID: String, monthStartDate: Date) returns String;

    action approveEntry(ID: UUID) returns String;
    action rejectEntry(ID: UUID, reason: String) returns String;
}