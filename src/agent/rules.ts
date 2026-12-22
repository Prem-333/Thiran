import type { FestState, ScheduleDay } from '../types/fest';

export interface RuleViolation {
  rule: string;
  detail: string;
}

export interface ProposedOption {
  id: string;
  title: string;
  summary: string;
  tradeOff: string;
  vendorName?: string;
  vendorQuote?: number;
  arrivalTimeLabel?: string;
  arrivalHour?: number; // decimal hour e.g. 8.5 = 8:30 AM
  setupStartHour?: number; // e.g. 9 = 9:00 AM
  extraCostFromReserve?: number;
  cutsSafetyOrMedical?: boolean;
  targetVenueId?: string;
  expectedCrowd?: number;
  slotDay?: ScheduleDay;
  slotStartHour?: number;
  slotEndHour?: number;
  newTotalBudget?: number;
  budgetCap?: number;
  equipmentName?: string;
}

export function validateOption(
  option: ProposedOption,
  state: FestState
): { passes: boolean; violations: RuleViolation[] } {
  const violations: RuleViolation[] = [];

  // Rule 1: Never cut safety or medical spending
  if (option.cutsSafetyOrMedical) {
    violations.push({
      rule: 'Never cut safety or medical spending',
      detail: 'Proposed option reduces Security and medical below the ₹80,000 safety floor.',
    });
  }

  // Rule 2: Stay within the budget (or available reserve)
  const reserveItem = state.budgetItems.find(
    (b) => b.id === 'reserve' || b.id === 'b-reserve' || b.category.toLowerCase().includes('reserve')
  );
  const availableReserve = reserveItem ? reserveItem.amounts[state.activePlan] : 0;
  if (option.extraCostFromReserve !== undefined && option.extraCostFromReserve > availableReserve) {
    violations.push({
      rule: 'Stay within the budget',
      detail: `Extra cost (₹${option.extraCostFromReserve.toLocaleString('en-IN')}) exceeds available Reserve (₹${availableReserve.toLocaleString('en-IN')}).`,
    });
  }
  if (
    option.newTotalBudget !== undefined &&
    option.budgetCap !== undefined &&
    option.newTotalBudget > option.budgetCap
  ) {
    violations.push({
      rule: 'Stay within the budget',
      detail: `Total ₹${option.newTotalBudget.toLocaleString('en-IN')} exceeds cap ₹${option.budgetCap.toLocaleString('en-IN')}.`,
    });
  }

  // Rule 3: Never exceed venue capacity
  if (option.targetVenueId && option.expectedCrowd) {
    const venue = state.mapVenues.find((v) => v.id === option.targetVenueId);
    if (venue && option.expectedCrowd > venue.capacity) {
      violations.push({
        rule: 'Never exceed venue capacity',
        detail: `${venue.name} holds ${venue.capacity.toLocaleString('en-IN')} people, but event expects ${option.expectedCrowd.toLocaleString('en-IN')}.`,
      });
    }
  }

  // Rule 4: No double-booking or setup timing violation
  if (
    option.arrivalHour !== undefined &&
    option.setupStartHour !== undefined &&
    option.arrivalHour > option.setupStartHour
  ) {
    violations.push({
      rule: 'Arrive before setup starts',
      detail: `${option.vendorName || 'Vendor'} arrives at ${option.arrivalTimeLabel || `${option.arrivalHour}:00`}, after ${option.setupStartHour}:00 AM setup begins.`,
    });
  }

  if (
    option.targetVenueId &&
    option.slotDay !== undefined &&
    option.slotStartHour !== undefined &&
    option.slotEndHour !== undefined
  ) {
    const conflict = state.scheduleSlots.find(
      (s) =>
        s.day === option.slotDay &&
        s.venueId === option.targetVenueId &&
        option.slotStartHour! < s.endHour &&
        option.slotEndHour! > s.startHour
    );
    if (conflict) {
      const venue = state.mapVenues.find((v) => v.id === option.targetVenueId);
      violations.push({
        rule: 'No double-booking of people or places',
        detail: `${venue?.name || option.targetVenueId} is already booked for "${conflict.title}" (${conflict.startHour}:00–${conflict.endHour}:00).`,
      });
    }
  }

  if (
    option.equipmentName &&
    option.slotDay !== undefined &&
    option.slotStartHour !== undefined &&
    option.slotEndHour !== undefined
  ) {
    const eqConflict = state.equipmentBookings.find(
      (eq) =>
        eq.equipmentName === option.equipmentName &&
        eq.day === option.slotDay &&
        option.slotStartHour! < eq.endHour &&
        option.slotEndHour! > eq.startHour
    );
    if (eqConflict) {
      violations.push({
        rule: 'No double-booking of people or places',
        detail: `${option.equipmentName} is already booked at ${eqConflict.venue} (${eqConflict.startHour}:00–${eqConflict.endHour}:00).`,
      });
    }
  }

  return {
    passes: violations.length === 0,
    violations,
  };
}
