export type StatusTone = 'green' | 'amber' | 'red' | 'neutral';

export type BudgetPlanId = 'save' | 'balanced' | 'big';

export type VenueStatus = 'Ready' | 'Setup' | 'Problem';
export type VenueType = 'Indoor' | 'Outdoor';

export type PriorityKind = 'Must-have' | 'Optional';

export type BudgetStatus = 'Paid' | 'Partial' | 'Unpaid' | 'Scheduled' | 'Held';

export interface FestDetails {
  name: string;
  type: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  expectedCrowd: number;
  totalBudget: number;
  backupReserveTarget: number;
}

export interface BlueprintVenue {
  id: string;
  name: string;
  type: VenueType;
  capacity: number;
  exits: number;
  powerPoints: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PriorityItem {
  id: string;
  label: string;
  description: string;
}

export interface TaskItem {
  id: string;
  title: string;
  area: string;
  owner: string;
  due: string;
  status: 'Overdue' | 'Due today' | 'In progress' | 'On track' | 'Done';
}

export interface ApprovalItem {
  id: string;
  title: string;
  requester: string;
  amountOrType: string;
  status: 'Overdue' | 'Waiting' | 'Ready' | 'Approved';
  notes: string;
}

export interface BudgetLineItem {
  id: string;
  category: string;
  priority: PriorityKind;
  amounts: Record<BudgetPlanId, number>;
  paid: number;
  dueDate: string;
  note?: string;
}

export interface MapVenue {
  id: string;
  name: string;
  type: VenueType;
  capacity: number;
  exits: number;
  exitsDetail: string;
  powerPoints: string;
  status: VenueStatus;
  problemNote?: string;
  currentEvent: string;
  eventTime: string;
  teamLead: string;
  teamLeadPhone: string;
  nextEvent: string;
}

export type ScheduleDay = 1 | 2 | 3;

export interface ScheduleSlot {
  id: string;
  day: ScheduleDay;
  venueId: string;
  title: string;
  kind: 'event' | 'setup';
  startHour: number;
  endHour: number;
  clash?: boolean;
  clashReason?: string;
}

export type VendorStatus = 'Pending' | 'Quoted' | 'Confirmed' | 'Overdue' | 'Paid' | 'Partial';

export interface VendorItem {
  id: string;
  name: string;
  service: string;
  quote: number;
  status: VendorStatus;
  deadline: string;
  backupVendor: string;
  backupPhone: string;
  contactPerson: string;
  phone: string;
  email: string;
  draftSubject: string;
  draftBody: string;
  lastSentAt?: string;
}

export interface VolunteerShift {
  id: string;
  day: ScheduleDay;
  role: string;
  venue: string;
  timeRange: string;
  hours: number;
  assigned: number;
  required: number;
  teamLead: string;
  assignedVolunteers: string[];
}

export interface TeamLead {
  id: string;
  name: string;
  area: string;
  phone: string;
}

export interface SpareVolunteer {
  id: string;
  name: string;
  year: string;
  hoursUsed: number;
  preferredRole: string;
}

export type RiskStatus = 'Open' | 'Watch' | 'Mitigated';

export interface RiskItem {
  id: string;
  title: string;
  likelihood: number;
  impact: number;
  owner: string;
  warningSign: string;
  actionPlan: string;
  status: RiskStatus;
}

export interface WhatIfRow {
  category: string;
  before: number;
  after: number;
  reason: string;
}

export interface WhatIfScenario {
  id: string;
  title: string;
  description: string;
  fundingChange: number;
  targetPlan: BudgetPlanId;
  rows: WhatIfRow[];
}

export interface VolunteerMobileShift {
  id: string;
  role: string;
  venue: string;
  dayLabel: string;
  timeRange: string;
  hours: number;
  status: 'Confirmed' | 'Pending' | 'Replacement requested';
  teamLead: string;
  teamLeadRole: string;
  teamLeadPhone: string;
  cannotAttendReason?: string;
}

export interface EquipmentBooking {
  id: string;
  equipmentName: string;
  venue: string;
  day: ScheduleDay;
  startHour: number;
  endHour: number;
  owner: string;
}

export interface ChangeHistoryEntry {
  id: string;
  timestamp: string;
  who: string;
  what: string;
  why: string;
  snapshot: string; // JSON snapshot of FestState before change (excluding history)
}

export type SponsorStatus = 'Received' | 'Partial' | 'Promised' | 'Withdrawn';

export interface SponsorItem {
  id: string;
  name: string;
  tier: string;
  promised: number;
  received: number;
  dueDate: string;
  status: SponsorStatus;
}

export interface IncidentReport {
  id: string;
  reporter: string;
  venue: string;
  category: 'Power issue' | 'Crowd queue' | 'Medical help' | 'Missing gear';
  note: string;
  reportedAt: string;
  status: 'Open' | 'Resolved';
}

export interface FestState {
  isAuthenticated: boolean;
  userEmail: string;
  userName: string;
  festDetails: FestDetails;
  setupDraftSavedAt: string;
  blueprintFileName: string | null;
  blueprintImageUrl: string | null;
  setupVenues: BlueprintVenue[];
  priorities: PriorityItem[];
  activePlan: BudgetPlanId;
  budgetItems: BudgetLineItem[];
  tasks: TaskItem[];
  approvals: ApprovalItem[];
  mapVenues: MapVenue[];
  scheduleSlots: ScheduleSlot[];
  vendors: VendorItem[];
  shifts: VolunteerShift[];
  teamLeads: TeamLead[];
  spareVolunteers: SpareVolunteer[];
  risks: RiskItem[];
  whatIfDecision: 'pending' | 'accepted' | 'rejected';
  activeScenarioId: string;
  volunteerMobileShifts: VolunteerMobileShift[];
  equipmentBookings: EquipmentBooking[];
  changeHistory: ChangeHistoryEntry[];
  sponsors: SponsorItem[];
  incidents: IncidentReport[];
}
