/** Slim people shapes adapted from College-Copilot Employee / attendance / payroll (no campus ids). */

export type HrPeopleStatus = "offered" | "offer_accepted" | "joined" | "offer_declined" | "exited";

export type HrPerson = {
  id: string;
  code: string;
  displayName: string;
  email: string;
  designation: string;
  department: string;
  employmentType: string;
  status: HrPeopleStatus | string;
  offerAcceptedAt: string | null;
  documentCount: number;
  verificationSubmitted: boolean;
};

export type HrAttendanceStatus = "present" | "absent" | "half_day" | "leave" | "wfh";

export type HrAttendanceRow = {
  id: string;
  date: string;
  employeeName: string;
  status: HrAttendanceStatus;
};

export type HrPayrollRun = {
  id: string;
  month: string;
  status: "draft" | "processed" | "paid";
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
};

export type HrPayslip = {
  id: string;
  payrollRunId: string;
  employeeCode: string;
  employeeName: string;
  month: string;
  gross: number;
  pf: number;
  employerPf: number;
  esi: number;
  tds: number;
  net: number;
  uan: string;
};
