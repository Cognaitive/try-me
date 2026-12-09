/**
 * Cognaitive-branded lite demo samples for attendance / payroll only.
 * Adapted from College-Copilot StaffAttendance / Payslip shapes; not real staff PII.
 */
import type { HrAttendanceRow, HrPayrollRun, HrPayslip } from "./types";

export const HR_DEMO_LABEL = "Demo sample (not live payroll or attendance)";

const DEMO_STAFF = [
  { code: "COG-001", name: "Asha Menon" },
  { code: "COG-002", name: "Rohan Desai" },
  { code: "COG-003", name: "Priya Nair" },
] as const;

export const hrDemoAttendance: HrAttendanceRow[] = [
  { id: "att-1", date: "2026-11-17", employeeName: DEMO_STAFF[0].name, status: "present" },
  { id: "att-2", date: "2026-11-17", employeeName: DEMO_STAFF[1].name, status: "wfh" },
  { id: "att-3", date: "2026-11-17", employeeName: DEMO_STAFF[2].name, status: "present" },
  { id: "att-4", date: "2026-11-18", employeeName: DEMO_STAFF[0].name, status: "present" },
  { id: "att-5", date: "2026-11-18", employeeName: DEMO_STAFF[1].name, status: "leave" },
  { id: "att-6", date: "2026-11-18", employeeName: DEMO_STAFF[2].name, status: "half_day" },
  { id: "att-7", date: "2026-11-19", employeeName: DEMO_STAFF[0].name, status: "present" },
  { id: "att-8", date: "2026-11-19", employeeName: DEMO_STAFF[1].name, status: "present" },
  { id: "att-9", date: "2026-11-19", employeeName: DEMO_STAFF[2].name, status: "absent" },
];

export const hrDemoPayrollRuns: HrPayrollRun[] = [
  {
    id: "run-2026-10",
    month: "2026-10",
    status: "paid",
    totalGross: 285000,
    totalDeductions: 34200,
    totalNet: 250800,
  },
  {
    id: "run-2026-11",
    month: "2026-11",
    status: "processed",
    totalGross: 285000,
    totalDeductions: 34200,
    totalNet: 250800,
  },
];

export const hrDemoPayslips: HrPayslip[] = [
  {
    id: "slip-1",
    payrollRunId: "run-2026-11",
    employeeCode: DEMO_STAFF[0].code,
    employeeName: DEMO_STAFF[0].name,
    month: "2026-11",
    gross: 95000,
    pf: 5400,
    employerPf: 5400,
    esi: 0,
    tds: 5700,
    net: 83900,
    uan: "100012345678",
  },
  {
    id: "slip-2",
    payrollRunId: "run-2026-11",
    employeeCode: DEMO_STAFF[1].code,
    employeeName: DEMO_STAFF[1].name,
    month: "2026-11",
    gross: 105000,
    pf: 6300,
    employerPf: 6300,
    esi: 0,
    tds: 6300,
    net: 92400,
    uan: "100023456789",
  },
  {
    id: "slip-3",
    payrollRunId: "run-2026-11",
    employeeCode: DEMO_STAFF[2].code,
    employeeName: DEMO_STAFF[2].name,
    month: "2026-11",
    gross: 85000,
    pf: 4800,
    employerPf: 4800,
    esi: 638,
    tds: 5100,
    net: 74462,
    uan: "100034567890",
  },
];

export function formatInr(n: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}
