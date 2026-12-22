import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth/crypto.ts';
import { withImmediateTransaction } from './db/database.ts';

export const DEMO_FEST_ID = 'fest-tarang-2027';
export const DEMO_ORGANISER_ID = 'user-organiser-aarav';
export const DEMO_ORGANISER_EMAIL = 'aarav.sharma@college.edu';
export const DEMO_ORGANISER_PASSWORD = 'FestPilot2027!';

export const DEMO_VOLUNTEER_USER_ID = 'user-volunteer-siddharth';
export const DEMO_VOLUNTEER_ID = 'vol-siddharth';
export const DEMO_VOLUNTEER_EMAIL = 'siddharth.rao@college.edu';
export const DEMO_VOLUNTEER_PASSWORD = 'Volunteer2027!';

export interface SeedResult {
  festId: string;
  organiserUserId: string;
  volunteerUserId: string;
  alreadySeeded: boolean;
}

export function seedDatabase(db: DatabaseSync): SeedResult {
  const existing = db
    .prepare('SELECT id FROM fests WHERE id = ?')
    .get(DEMO_FEST_ID) as { id: string } | undefined;

  if (existing) {
    const sponsorCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM sponsors WHERE fest_id = ?')
      .get(DEMO_FEST_ID) as { cnt: number };
    if (sponsorCount.cnt === 0) {
      withImmediateTransaction(db, () => {
        const insertSponsor = db.prepare(
          'INSERT INTO sponsors (id, fest_id, name, tier, promised, received, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        for (const sp of [
          ['spn1', 'Apex Tech Corp', 'Co-title', 300000, 200000, '05 Jan 2027', 'Partial'],
          ['spn2', 'FinServe India', 'Main stage', 200000, 0, '15 Jan 2027', 'Promised'],
          ['spn3', 'Campus Alumni Trust', 'Safety & cultural', 200000, 200000, '10 Dec 2026', 'Received'],
          ['spn4', 'GreenBrew Drinks', 'Food court', 100000, 50000, '20 Jan 2027', 'Partial'],
        ]) {
          insertSponsor.run(sp[0], DEMO_FEST_ID, sp[1], sp[2], sp[3], sp[4], sp[5], sp[6]);
        }
      });
    }
    return {
      festId: DEMO_FEST_ID,
      organiserUserId: DEMO_ORGANISER_ID,
      volunteerUserId: DEMO_VOLUNTEER_USER_ID,
      alreadySeeded: true,
    };
  }

  return withImmediateTransaction(db, () => {
    const insertUser = db.prepare(
      'INSERT INTO users (id, email, full_name, password_hash) VALUES (?, ?, ?, ?)'
    );
    insertUser.run(
      DEMO_ORGANISER_ID,
      DEMO_ORGANISER_EMAIL,
      'Aarav Sharma',
      hashPassword(DEMO_ORGANISER_PASSWORD)
    );
    insertUser.run(
      DEMO_VOLUNTEER_USER_ID,
      DEMO_VOLUNTEER_EMAIL,
      'Siddharth Rao',
      hashPassword(DEMO_VOLUNTEER_PASSWORD)
    );

    db.prepare(
      `INSERT INTO fests (
        id, name, type, start_date, end_date, expected_crowd,
        blueprint_file_name, setup_draft_saved_at, active_plan,
        active_scenario_id, what_if_decision, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      DEMO_FEST_ID,
      'Tarang 2027',
      'Cultural and tech fest',
      '2027-03-12',
      '2027-03-14',
      2500,
      null,
      '9:48 AM',
      'balanced',
      'scen-sponsor-withdraw-2l',
      'pending',
      DEMO_ORGANISER_ID
    );

    db.prepare(
      'INSERT INTO fest_budget_settings (fest_id, total_budget, backup_reserve_target) VALUES (?, ?, ?)'
    ).run(DEMO_FEST_ID, 800000, 40000);

    const insertMember = db.prepare(
      'INSERT INTO fest_members (id, fest_id, user_id, role) VALUES (?, ?, ?, ?)'
    );
    insertMember.run('fm-org-1', DEMO_FEST_ID, DEMO_ORGANISER_ID, 'organiser');
    insertMember.run('fm-vol-1', DEMO_FEST_ID, DEMO_VOLUNTEER_USER_ID, 'volunteer');

    const insertPriority = db.prepare(
      'INSERT INTO fest_priorities (id, fest_id, slug, label, description, rank) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const priorities: Array<[string, string, string, number]> = [
      ['safety', 'Safety', 'Crowd control, medical desk, exits and fire NOC', 1],
      ['artists', 'Artists', 'Headliner band, DJ night and travel', 2],
      ['events', 'Events', 'Stage competitions, workshops and talks', 3],
      ['food', 'Food', 'Student food court and artist hospitality', 4],
      ['decor', 'Decor', 'Signage, backdrop banners and entry arch', 5],
    ];
    for (const [slug, label, desc, rank] of priorities) {
      insertPriority.run(`prio-${slug}`, DEMO_FEST_ID, slug, label, desc, rank);
    }

    // Unified venues
    const insertVenue = db.prepare(
      `INSERT INTO venues (
        id, fest_id, slug, name, type, capacity, exits, exits_detail,
        power_points, power_points_detail, x, y, w, h,
        status, problem_note, team_lead_name, team_lead_phone, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const venues: Array<[string, string, string, 'Indoor' | 'Outdoor', number, number, string, number, string, number, number, number, number, 'Ready' | 'Setup' | 'Problem', string | null, string, string, number]> = [
      ['main-ground', 'main-ground', 'Main Ground', 'Outdoor', 2000, 4, '4 exits (North, East, South, Gate 3)', 6, '6 points (4 active, 2 offline)', 8, 12, 38, 36, 'Problem', 'Power load test exceeded 65 kVA. Second 40 kVA DG set required.', 'Rohan Kulkarni', '+91 98204 51120', 1],
      ['auditorium', 'auditorium', 'Auditorium', 'Indoor', 600, 3, '3 exits (Main foyer, Left wing, Backstage)', 4, '4 points (4 active)', 54, 12, 36, 32, 'Ready', null, 'Kabir Sharma', '+91 98204 33891', 2],
      ['seminar-a', 'seminar-a', 'Seminar Hall A', 'Indoor', 180, 2, '2 exits (Corridor front, Rear stair)', 2, '2 points (2 active)', 35, 52, 24, 18, 'Ready', null, 'Kabir Sharma', '+91 98204 33891', 3],
      ['food-court', 'food-court', 'Food Court Lawn', 'Outdoor', 500, 3, '3 exits (Gate 1 side, Central walk, West lane)', 4, '4 points (3 active, 1 inspection)', 8, 60, 24, 28, 'Setup', null, 'Meera Joshi', '+91 98204 60412', 4],
      ['amphitheatre', 'amphitheatre', 'Amphitheatre', 'Outdoor', 350, 2, '2 exits (East steps, West steps)', 2, '2 points (1 active, 1 pending)', 64, 56, 26, 30, 'Setup', null, 'Rohan Kulkarni', '+91 98204 51120', 5],
    ];
    for (const v of venues) {
      insertVenue.run(v[0], DEMO_FEST_ID, v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], v[13], v[14], v[15], v[16], v[17]);
    }

    // Schedule slots (trigger auto-flags s7 clash on Auditorium Day 1)
    const insertSlot = db.prepare(
      'INSERT INTO schedule_slots (id, fest_id, venue_id, day, title, kind, start_hour, end_hour) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const slots: Array<[string, number, string, string, 'event' | 'setup', number, number]> = [
      ['s1', 1, 'main-ground', 'Setup: Main stage truss & sound', 'setup', 9, 14],
      ['s2', 1, 'main-ground', 'Setup: Band soundcheck', 'setup', 16, 18],
      ['s3', 1, 'main-ground', 'Opening concert · Headliner', 'event', 18, 21],
      ['s4', 1, 'auditorium', 'Setup: Lighting & mic check', 'setup', 9, 10],
      ['s5', 1, 'auditorium', 'Inauguration ceremony', 'event', 10, 12],
      ['s6', 1, 'auditorium', 'Classical dance finals', 'event', 14, 17],
      ['s7', 1, 'auditorium', 'Clash: Debate setup', 'setup', 16, 17],
      ['s8', 1, 'auditorium', 'Debate semi-final', 'event', 17, 19],
      ['s9', 1, 'seminar-a', 'UI design workshop', 'event', 10, 12],
      ['s10', 1, 'seminar-a', 'Setup: Quiz buzzer rig', 'setup', 13, 14],
      ['s11', 1, 'seminar-a', 'General quiz prelims', 'event', 14, 16],
      ['s12', 1, 'food-court', 'Setup: Stall power & counters', 'setup', 9, 11],
      ['s13', 1, 'food-court', 'Student food stalls open', 'event', 11, 21],
      ['s14', 1, 'amphitheatre', 'Setup: Acoustic PA check', 'setup', 13, 14],
      ['s15', 1, 'amphitheatre', 'Acoustic solo rounds', 'event', 15, 17],
      ['s16', 1, 'amphitheatre', 'Open mic night', 'event', 18, 20],
      ['s17', 2, 'main-ground', 'Setup: Battle of bands backline', 'setup', 10, 12],
      ['s18', 2, 'main-ground', 'Battle of bands', 'event', 14, 17],
      ['s19', 2, 'main-ground', 'DJ night', 'event', 18, 21],
      ['s20', 2, 'auditorium', 'Street play finals', 'event', 11, 14],
      ['s21', 2, 'auditorium', 'Stand-up showcase', 'event', 16, 18],
      ['s22', 2, 'seminar-a', 'Hardware hackathon pitch', 'event', 10, 13],
      ['s23', 2, 'food-court', 'Student food stalls open', 'event', 10, 21],
      ['s24', 2, 'amphitheatre', 'Poetry slam', 'event', 15, 17],
      ['s25', 3, 'main-ground', 'Setup: Finale rig check', 'setup', 12, 15],
      ['s26', 3, 'main-ground', 'Closing concert & awards', 'event', 17, 21],
      ['s27', 3, 'auditorium', 'Debate grand finale', 'event', 11, 13],
      ['s28', 3, 'auditorium', 'Short film screening', 'event', 14, 16],
      ['s29', 3, 'seminar-a', 'Robotics showcase', 'event', 10, 13],
      ['s30', 3, 'food-court', 'Student food stalls open', 'event', 10, 20],
      ['s31', 3, 'amphitheatre', 'Volunteer wrap huddle', 'event', 15, 16],
    ];
    for (const sl of slots) {
      insertSlot.run(sl[0], DEMO_FEST_ID, sl[2], sl[1], sl[3], sl[4], sl[5], sl[6]);
    }

    // Tasks & Approvals
    const insertTask = db.prepare(
      'INSERT INTO tasks (id, fest_id, title, area, owner, due_label, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const t of [
      ['t1', 'Confirm backup generator vendor', 'Logistics', 'Rohan Kulkarni', 'Today, 2:00 PM', 'Overdue'],
      ['t2', 'Sign sound & light advance cheque', 'Stage', 'Ananya Nair', 'Today, 5:00 PM', 'Due today'],
      ['t3', 'Submit fire NOC to campus office', 'Safety', 'Priya Menon', 'Today, 6:00 PM', 'Due today'],
      ['t4', 'Lock Day 2 main stage slots', 'Schedule', 'Kabir Sharma', 'Tomorrow', 'In progress'],
      ['t5', 'Verify 18 volunteer ID sheets', 'Volunteers', 'Meera Joshi', 'Tomorrow', 'On track'],
    ]) {
      insertTask.run(t[0], DEMO_FEST_ID, t[1], t[2], t[3], t[4], t[5]);
    }

    const insertApproval = db.prepare(
      'INSERT INTO approvals (id, fest_id, title, requester, amount_or_type, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const a of [
      ['a1', 'Main stage LED wall quote', 'Rohan Kulkarni', '₹1,60,000', 'Overdue', 'Includes main PA, line array, LED backdrop, and truss setup for 3 days.'],
      ['a2', 'Food stall vendor deposit', 'Meera Joshi', '₹35,000', 'Waiting', 'Refundable advance for 8 student food stalls and power hookups.'],
      ['a3', 'Campus overnight access pass', 'Priya Menon', 'Safety', 'Ready', 'Allows stage rig crew entry from 11:00 PM to 5:00 AM on 11 Mar.'],
      ['a4', 'Artist hospitality hotel block', 'Kabir Sharma', '₹28,000', 'Waiting', '4 twin rooms held near campus from 12–13 Mar; refundable until 1 Mar.'],
    ]) {
      insertApproval.run(a[0], DEMO_FEST_ID, a[1], a[2], a[3], a[4], a[5]);
    }

    // Budget Plans & Items
    const insertPlan = db.prepare(
      'INSERT INTO budget_plans (id, fest_id, tier, name) VALUES (?, ?, ?, ?)'
    );
    insertPlan.run('plan-save', DEMO_FEST_ID, 'save', 'Save Money');
    insertPlan.run('plan-balanced', DEMO_FEST_ID, 'balanced', 'Balanced');
    insertPlan.run('plan-big', DEMO_FEST_ID, 'big', 'Big Show');

    const insertBudgetItem = db.prepare(
      'INSERT INTO budget_items (id, fest_id, category, priority, paid, due_date, note, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const insertAlloc = db.prepare(
      'INSERT INTO budget_plan_allocations (id, fest_id, budget_plan_id, budget_item_id, amount) VALUES (?, ?, ?, ?, ?)'
    );

    const budgetRows: Array<[string, string, 'Must-have' | 'Optional', number, number, number, number, string, string | null, number]> = [
      ['b-artists', 'Artists', 'Must-have', 160000, 240000, 340000, 80000, '15 Jan 2027', null, 1],
      ['b-stage', 'Stage, sound and light', 'Must-have', 120000, 160000, 220000, 45000, '22 Jan 2027', null, 2],
      ['b-food', 'Food and hospitality', 'Optional', 70000, 100000, 130000, 0, '05 Feb 2027', null, 3],
      ['b-security', 'Security and medical', 'Must-have', 80000, 80000, 100000, 0, '10 Feb 2027', null, 4],
      ['b-marketing', 'Marketing', 'Optional', 30000, 60000, 80000, 60000, '18 Dec 2026', null, 5],
      ['b-logistics', 'Logistics', 'Must-have', 60000, 80000, 100000, 0, '20 Feb 2027', null, 6],
      ['b-reserve', 'Reserve', 'Must-have', 80000, 80000, 80000, 0, '—', 'Held for emergency expenses', 7],
    ];
    for (const r of budgetRows) {
      insertBudgetItem.run(r[0], DEMO_FEST_ID, r[1], r[2], r[6], r[7], r[8], r[9]);
      insertAlloc.run(`alloc-save-${r[0]}`, DEMO_FEST_ID, 'plan-save', r[0], r[3]);
      insertAlloc.run(`alloc-balanced-${r[0]}`, DEMO_FEST_ID, 'plan-balanced', r[0], r[4]);
      insertAlloc.run(`alloc-big-${r[0]}`, DEMO_FEST_ID, 'plan-big', r[0], r[5]);
    }

    // What-If Scenarios
    const insertScenario = db.prepare(
      'INSERT INTO what_if_scenarios (id, fest_id, slug, title, description, funding_change, target_plan) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const insertScenRow = db.prepare(
      'INSERT INTO what_if_scenario_rows (id, fest_id, scenario_id, category, before_amount, after_amount, reason, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );

    insertScenario.run(
      'scen-sponsor-withdraw-2l',
      DEMO_FEST_ID,
      'sponsor-withdraw-2l',
      'Sponsor withdraws ₹2,00,000',
      'Rebalances Tarang 2027 from ₹8,00,000 (Balanced) to ₹6,00,000 (Save Money) while protecting Safety and Reserve.',
      -200000,
      'save'
    );
    for (const [idx, row] of [
      ['Artists', 240000, 160000, 'Switch to regional headliner and trim travel from 2 nights to 1.'],
      ['Stage, sound and light', 160000, 120000, 'Drop side LED wings; keep main PA and lighting rig intact.'],
      ['Food and hospitality', 100000, 70000, 'Use student coupon cap and smaller backstage catering menu.'],
      ['Security and medical', 80000, 80000, 'Protected. Non-negotiable for 2,500-student crowd safety.'],
      ['Marketing', 60000, 30000, 'Shift off-campus print ads to campus posters and digital posts.'],
      ['Logistics', 80000, 60000, 'Reuse college chairs and tents; keep DG backup set unchanged.'],
      ['Reserve', 80000, 80000, 'Protected. Held for emergency expenses during the fest.'],
    ].entries()) {
      insertScenRow.run(`sr-w-${idx + 1}`, DEMO_FEST_ID, 'scen-sponsor-withdraw-2l', row[0], row[1], row[2], row[3], idx + 1);
    }

    insertScenario.run(
      'scen-sponsor-boost-2.5l',
      DEMO_FEST_ID,
      'sponsor-boost-2.5l',
      'Title sponsor adds ₹2,50,000',
      'Scales Tarang 2027 from ₹8,00,000 (Balanced) to ₹10,50,000 (Big Show) to expand artist lineup and venue capacity.',
      250000,
      'big'
    );
    for (const [idx, row] of [
      ['Artists', 240000, 340000, 'Add national headliner slot and full soundcrew rider.'],
      ['Stage, sound and light', 160000, 220000, 'Add side LED wings and extended truss lighting.'],
      ['Food and hospitality', 100000, 130000, 'Expand artist green-room hospitality and volunteer meals.'],
      ['Security and medical', 80000, 100000, 'Add 6 extra barricaded lane guards and ambulance standby.'],
      ['Marketing', 60000, 80000, 'Add city-wide college outreach and photo/video coverage.'],
      ['Logistics', 80000, 100000, 'Add twin 65 kVA DG sets and extra chemical toilets.'],
      ['Reserve', 80000, 80000, 'Held steady at baseline emergency floor.'],
    ].entries()) {
      insertScenRow.run(`sr-b-${idx + 1}`, DEMO_FEST_ID, 'scen-sponsor-boost-2.5l', row[0], row[1], row[2], row[3], idx + 1);
    }

    // Vendors
    const insertVendor = db.prepare(
      `INSERT INTO vendors (
        id, fest_id, name, service, quote, status, deadline, backup_vendor,
        backup_phone, contact_person, phone, email, draft_subject, draft_body
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const v of [
      ['v1', 'Decibel Pro Audio', 'Stage, sound and light', 160000, 'Pending', '28 Dec 2026', 'SoundWave Events', '+91 98192 77012', 'Vikram Deshmukh', '+91 98210 44318', 'vikram@decibelpro.in', 'Quote request: Tarang 2027 stage, sound & light (12–14 Mar)', 'Hi Vikram, please share a revised itemized quote for Tarang 2027 (12–14 Mar 2027, 2,500 students) covering main ground PA, line array, stage lighting, and LED wall within ₹1,60,000 incl. GST. Setup starts 12 Mar at 9:00 AM. Please confirm by 28 Dec 2026.'],
      ['v2', 'Spice Route Caterers', 'Food and hospitality', 100000, 'Quoted', '05 Jan 2027', 'Campus Bites Co.', '+91 98201 88420', 'Farah Qureshi', '+91 98203 19044', 'orders@spiceroutecatering.in', 'Quote request: Tarang 2027 backstage & volunteer meals', 'Hi Farah, please confirm per-plate pricing for 48 volunteers and artist backstage hospitality across 12–14 Mar 2027 within ₹1,00,000 incl. GST.'],
      ['v3', 'SafeGuard Security', 'Security and medical', 80000, 'Confirmed', '10 Feb 2027', 'ShieldForce LLP', '+91 98220 33115', 'Harish Nair', '+91 98207 62210', 'harish@safeguardllp.in', 'Confirmation: Tarang 2027 gate guards & EMT standby', 'Hi Harish, confirming 16 trained guards and 1 standby ambulance with EMT team for 12–14 Mar 2027 at ₹80,000 total.'],
      ['v4', 'VoltGrid Rentals', 'Logistics (DG sets)', 80000, 'Overdue', '20 Dec 2026', 'Metro Power Hire', '+91 98211 50499', 'Sanjay Iyer', '+91 98199 40821', 'sanjay@voltgridrentals.in', 'Urgent quote request: 65 kVA + 40 kVA backup DG sets', 'Hi Sanjay, the quote deadline passed on 20 Dec 2026. Please send availability and diesel-included rate for twin DG sets by tomorrow, or we will move to our backup vendor.'],
      ['v5', 'PrintCraft Studio', 'Marketing and print', 60000, 'Paid', '18 Dec 2026', 'PixelPress Media', '+91 98208 11902', 'Neha Kapoor', '+91 98205 71280', 'neha@printcraftstudio.in', 'Print proof follow-up: Tarang 2027 stage banners', 'Hi Neha, payment of ₹60,000 is settled. Please share the physical color proof for main arch banners before running the full batch.'],
      ['v6', 'Aarohan Artist Desk', 'Artists and travel', 240000, 'Partial', '15 Jan 2027', 'EchoLive Agency', '+91 98215 90123', 'Devika Sen', '+91 98206 34099', 'bookings@aarohanartists.in', 'Balance & rider confirmation: Tarang 2027 headliner', 'Hi Devika, ₹80,000 advance is paid. Please send the final technical rider and travel itinerary for Day 1 headliner before 10 Jan 2027.'],
    ]) {
      insertVendor.run(v[0], DEMO_FEST_ID, v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12]);
    }

    // Team Leads
    const insertLead = db.prepare(
      'INSERT INTO team_leads (id, fest_id, name, area, phone) VALUES (?, ?, ?, ?, ?)'
    );
    insertLead.run('tl1', DEMO_FEST_ID, 'Priya Menon', 'Safety & Gates', '+91 98204 71209');
    insertLead.run('tl2', DEMO_FEST_ID, 'Rohan Kulkarni', 'Stage & Logistics', '+91 98204 51120');
    insertLead.run('tl3', DEMO_FEST_ID, 'Kabir Sharma', 'Events & Ushers', '+91 98204 33891');
    insertLead.run('tl4', DEMO_FEST_ID, 'Meera Joshi', 'Hospitality & Food', '+91 98204 60412');

    // Volunteers (active + spare; Siddharth Rao linked to user-volunteer-siddharth)
    const insertVol = db.prepare(
      'INSERT INTO volunteers (id, fest_id, user_id, name, email, phone, year, preferred_role, is_spare) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertVol.run(DEMO_VOLUNTEER_ID, DEMO_FEST_ID, DEMO_VOLUNTEER_USER_ID, 'Siddharth Rao', DEMO_VOLUNTEER_EMAIL, '+91 98200 11001', '2nd year', 'Gate check-in', 0);

    const spareSeed: Array<[string, string, string, string]> = [
      ['vol-sp-nisha', 'Nisha Verma', '3rd year', 'Medical & help desk'],
      ['vol-sp-arjun', 'Arjun Patel', '1st year', 'Stage runner'],
      ['vol-sp-diya', 'Diya Nair', '2nd year', 'Food court desk'],
      ['vol-sp-karan', 'Karan Mehta', '3rd year', 'Gate check-in'],
      ['vol-sp-tanvi', 'Tanvi Desai', '1st year', 'Auditorium usher'],
    ];
    for (const [id, name, yr, role] of spareSeed) {
      insertVol.run(id, DEMO_FEST_ID, null, name, null, null, yr, role, 1);
    }

    const rosterNames = [
      'Riya S.', 'Aman K.', 'Sneha M.', 'Vikram J.', 'Pooja D.', 'Harsh N.',
      'Kunal P.', 'Isha T.', 'Rohit B.',
      'Varun M.', 'Aditi R.', 'Deepak C.', 'Maya K.',
      'Shreya V.', 'Nikhil A.', 'Ritika L.', 'Omkar S.', 'Zoya F.',
      'Tanya B.', 'Pranav G.', 'Sanya K.', 'Yash D.',
      'Kavya N.', 'Manav P.',
      'Simran H.', 'Dev K.',
      'Aarti R.',
    ];
    const rosterIds = new Map<string, string>();
    rosterNames.forEach((name, idx) => {
      const id = `vol-r-${idx + 1}`;
      rosterIds.set(name, id);
      insertVol.run(id, DEMO_FEST_ID, null, name, null, null, '2nd year', null, 0);
    });
    rosterIds.set('Siddharth Rao', DEMO_VOLUNTEER_ID);
    rosterIds.set('Nisha Verma', 'vol-sp-nisha');
    rosterIds.set('Karan Mehta', 'vol-sp-karan');

    // Shifts
    const insertShift = db.prepare(
      'INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const shiftDefs: Array<[string, number, string, string | null, string, string, number, number, string, Array<{ vol: string; status: 'Confirmed' | 'Pending' }>]> = [
      ['sh1', 1, 'Gate check-in', null, 'Gate 1 (Main Entry)', '9:00 AM – 1:00 PM', 4, 6, 'tl1', [
        { vol: 'Riya S.', status: 'Confirmed' }, { vol: 'Aman K.', status: 'Confirmed' }, { vol: 'Sneha M.', status: 'Confirmed' },
        { vol: 'Vikram J.', status: 'Confirmed' }, { vol: 'Pooja D.', status: 'Confirmed' }, { vol: 'Harsh N.', status: 'Confirmed' },
      ]],
      ['sh2', 1, 'Gate check-in', null, 'Gate 1 (Main Entry)', '1:00 PM – 7:00 PM', 6, 6, 'tl1', [
        { vol: 'Siddharth Rao', status: 'Confirmed' }, { vol: 'Kunal P.', status: 'Confirmed' }, { vol: 'Isha T.', status: 'Confirmed' }, { vol: 'Rohit B.', status: 'Confirmed' },
      ]],
      ['sh3', 1, 'Stage runner', 'main-ground', 'Main Ground', '10:00 AM – 3:00 PM', 5, 4, 'tl2', [
        { vol: 'Varun M.', status: 'Confirmed' }, { vol: 'Aditi R.', status: 'Confirmed' }, { vol: 'Deepak C.', status: 'Confirmed' }, { vol: 'Maya K.', status: 'Confirmed' },
      ]],
      ['sh4', 1, 'Auditorium usher', 'auditorium', 'Auditorium', '2:00 PM – 6:00 PM', 4, 5, 'tl3', [
        { vol: 'Shreya V.', status: 'Confirmed' }, { vol: 'Nikhil A.', status: 'Confirmed' }, { vol: 'Ritika L.', status: 'Confirmed' },
        { vol: 'Omkar S.', status: 'Confirmed' }, { vol: 'Zoya F.', status: 'Confirmed' },
      ]],
      ['sh5', 1, 'Food court desk', 'food-court', 'Food Court Lawn', '11:00 AM – 4:00 PM', 5, 4, 'tl4', [
        { vol: 'Tanya B.', status: 'Confirmed' }, { vol: 'Pranav G.', status: 'Confirmed' }, { vol: 'Sanya K.', status: 'Confirmed' }, { vol: 'Yash D.', status: 'Confirmed' },
      ]],
      ['sh6', 1, 'Medical & help desk', 'main-ground', 'Gate 3 / Main Ground', '3:00 PM – 9:00 PM', 6, 4, 'tl1', [
        { vol: 'Kavya N.', status: 'Confirmed' }, { vol: 'Manav P.', status: 'Confirmed' },
      ]],
      ['sh7', 1, 'Registration desk', 'seminar-a', 'Seminar Hall A', '9:00 AM – 12:00 PM', 3, 3, 'tl3', [
        { vol: 'Simran H.', status: 'Confirmed' }, { vol: 'Dev K.', status: 'Confirmed' }, { vol: 'Karan Mehta', status: 'Confirmed' },
      ]],
      ['sh8', 1, 'Inauguration hospitality', 'auditorium', 'Auditorium', '9:30 AM – 11:30 AM', 2, 2, 'tl3', [
        { vol: 'Aarti R.', status: 'Confirmed' }, { vol: 'Nisha Verma', status: 'Confirmed' },
      ]],
      ['sh9', 2, 'Gate check-in', null, 'Gate 1 (Main Entry)', '10:00 AM – 4:00 PM', 6, 6, 'tl1', [
        { vol: 'Riya S.', status: 'Confirmed' }, { vol: 'Aman K.', status: 'Confirmed' }, { vol: 'Sneha M.', status: 'Confirmed' },
        { vol: 'Vikram J.', status: 'Confirmed' }, { vol: 'Pooja D.', status: 'Confirmed' }, { vol: 'Harsh N.', status: 'Confirmed' },
      ]],
      ['sh10', 2, 'Stage runner', 'main-ground', 'Main Ground', '10:00 AM – 2:00 PM', 4, 4, 'tl2', [
        { vol: 'Siddharth Rao', status: 'Confirmed' }, { vol: 'Varun M.', status: 'Confirmed' }, { vol: 'Aditi R.', status: 'Confirmed' },
      ]],
      ['sh11', 3, 'Crowd exit guide', null, 'Gate 3 (Emergency Exit)', '5:00 PM – 9:00 PM', 4, 4, 'tl1', [
        { vol: 'Kunal P.', status: 'Confirmed' }, { vol: 'Isha T.', status: 'Confirmed' }, { vol: 'Rohit B.', status: 'Confirmed' }, { vol: 'Zoya F.', status: 'Confirmed' },
      ]],
      ['sh12', 3, 'Auditorium usher', 'auditorium', 'Auditorium', '2:00 PM – 6:00 PM', 4, 4, 'tl3', [
        { vol: 'Siddharth Rao', status: 'Pending' }, { vol: 'Shreya V.', status: 'Confirmed' }, { vol: 'Nikhil A.', status: 'Confirmed' },
      ]],
    ];

    const insertAssign = db.prepare(
      'INSERT INTO shift_assignments (id, fest_id, shift_id, volunteer_id, status) VALUES (?, ?, ?, ?, ?)'
    );
    let assignCounter = 1;
    for (const sh of shiftDefs) {
      insertShift.run(sh[0], DEMO_FEST_ID, sh[1], sh[2], sh[3], sh[4], sh[5], sh[6], sh[7], sh[8]);
      for (const a of sh[9]) {
        const volId = rosterIds.get(a.vol);
        if (!volId) throw new Error(`Missing volunteer seed ID for ${a.vol}`);
        insertAssign.run(`sa-${assignCounter++}`, DEMO_FEST_ID, sh[0], volId, a.status);
      }
    }

    // Risks
    const insertRisk = db.prepare(
      'INSERT INTO risks (id, fest_id, title, likelihood, impact, owner, warning_sign, action_plan, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const r of [
      ['r1', 'Sponsor payout delayed past Jan 15', 4, 4, 'Ananya Nair', 'No signed PO by Jan 5', 'Trigger Save Money budget draft (₹6,00,000)', 'Open'],
      ['r2', 'Main ground power overload', 3, 4, 'Rohan Kulkarni', 'Load exceeds 65 kVA test', 'Book second 40 kVA DG set from backup', 'Open'],
      ['r3', 'Evening gate crowd bottleneck', 3, 4, 'Priya Menon', 'Queue over 15 min at rehearsal', 'Open Gate 3 exit-only lane and add 2 volunteers', 'Open'],
      ['r4', 'Headliner flight delay on Day 1', 3, 3, 'Kabir Sharma', 'Delay over 2 hrs on tracker', 'Swap opening band slot from 6 PM to 7:30 PM', 'Watch'],
      ['r5', 'Light drizzle during outdoor concert', 2, 4, 'Rohan Kulkarni', 'Forecast above 40% on Mar 10', 'Keep waterproof truss covers and Auditorium backup', 'Watch'],
      ['r6', 'Volunteer dropout on evening shift', 3, 2, 'Meera Joshi', 'Fewer than 4 confirmations by Mar 8', 'Call spare volunteers list (available backup)', 'Watch'],
      ['r7', 'Fire NOC paperwork delayed', 2, 2, 'Priya Menon', 'No stamp from campus office by Jan 10', 'Escalate to faculty coordinator in person', 'Mitigated'],
      ['r8', 'Print banner color mismatch', 1, 3, 'Meera Joshi', 'Test proof differs from palette', 'Approve physical proof before full run', 'Mitigated'],
    ]) {
      insertRisk.run(r[0], DEMO_FEST_ID, r[1], r[2], r[3], r[4], r[5], r[6], r[7]);
    }

    // Sponsors
    const insertSponsor = db.prepare(
      'INSERT INTO sponsors (id, fest_id, name, tier, promised, received, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const sp of [
      ['spn1', 'Apex Tech Corp', 'Co-title', 300000, 200000, '05 Jan 2027', 'Partial'],
      ['spn2', 'FinServe India', 'Main stage', 200000, 0, '15 Jan 2027', 'Promised'],
      ['spn3', 'Campus Alumni Trust', 'Safety & cultural', 200000, 200000, '10 Dec 2026', 'Received'],
      ['spn4', 'GreenBrew Drinks', 'Food court', 100000, 50000, '20 Jan 2027', 'Partial'],
    ]) {
      insertSponsor.run(sp[0], DEMO_FEST_ID, sp[1], sp[2], sp[3], sp[4], sp[5], sp[6]);
    }

    return {
      festId: DEMO_FEST_ID,
      organiserUserId: DEMO_ORGANISER_ID,
      volunteerUserId: DEMO_VOLUNTEER_USER_ID,
      alreadySeeded: false,
    };
  });
}

