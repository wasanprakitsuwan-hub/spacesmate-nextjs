/**
 * The owner dashboard — where a customer lands after paying.
 *
 * WHY THIS ONE IS NOT JUST LABELS
 *   Three kinds of string here are statements the business has to stand behind,
 *   and they are the reason this file exists rather than a quick find-replace:
 *
 *   1 · confirm() dialogs. `unpublishConfirm` and `deleteConfirm` are the last
 *       thing between an owner and an irreversible action. Before this, an
 *       English owner clicked OK on a Thai sentence. Each one must say exactly
 *       what happens and what becomes of the slot.
 *
 *   2 · Anything about money. `prorationNote` describes how Stripe charges a
 *       mid-term upgrade; `cancelAtPeriodEnd` and `cancelImmediate` describe
 *       what an owner keeps after cancelling. These are promises. If the
 *       billing behaviour changes, these change in both languages in the same
 *       commit — same rule as the consent line in lib/auth-i18n.
 *
 *   3 · Slot mechanics. One slot publishes one listing, and since 26 Oct
 *       2026 it stays with that listing for its whole term: taking the
 *       listing down does not free the slot for another one, the days keep
 *       counting, and the listing can go back up on the same slot until it
 *       expires. Owners get this wrong and open support tickets, so the
 *       English has to carry the whole idea, not a literal rendering of it.
 *
 * NOTHING HERE IS A STORED VALUE
 *   Checked before translating, because a display string doubling as a stored
 *   value has caught this codebase four times (districts, amenities, room
 *   types, the manage form). The dashboard writes `form` straight through to
 *   /api/owner/listings, and every value in it is already a stable key chosen
 *   elsewhere. The package and property-type labels come from typeLabel() and
 *   pkgLabel() in SharedListingForm, which map a stored id to a label.
 */
export type Locale = 'th' | 'en'

export const DASH_T = {
  th: {
    // ── Chrome ──
    myListings: 'ประกาศของฉัน',
    newListing: 'ลงประกาศใหม่',
    signOut: 'ออกจากระบบ',
    website: 'เว็บไซต์',

    // ── Common ──
    loading: 'กำลังโหลด...',
    saving: 'กำลังบันทึก...',
    cancel: 'ยกเลิก',
    back: 'กลับ',
    error: 'เกิดข้อผิดพลาด',
    days: 'วัน',
    months: 'เดือน',
    year: 'ปี',
    slots: 'แพ็กเกจ',
    unlimited: 'ไม่จำกัด',

    // ── Listing list ──
    allListings: 'ประกาศทั้งหมด',
    listingTable: 'รายการประกาศ',
    noListings: 'ยังไม่มีประกาศ',
    startFirst: 'เริ่มต้นลงประกาศทรัพย์สินแรกของคุณวันนี้',
    addListing: 'เพิ่มประกาศใหม่',
    colProperty: 'ทรัพย์สิน',
    colType: 'ประเภท',
    colPrice: 'ราคา',
    colStatus: 'สถานะ',
    colPackage: 'แพ็กเกจ',
    editListing: 'แก้ไขประกาศ',
    saveChanges: 'บันทึกการเปลี่ยนแปลง',

    // ── Statuses ──
    statusPublished: 'เผยแพร่อยู่',
    statusDraft: 'ฉบับร่าง',
    statusPending: 'รอตรวจสอบ',
    statusExpired: 'พักการเผยแพร่',
    statusDisabled: 'ปิดใช้งาน',

    // ── Publish / unpublish ──
    publish: 'เผยแพร่',
    publishListing: 'เผยแพร่ประกาศ',
    publishNow: 'ประกาศจะเผยแพร่บนเว็บไซต์ทันที',
    publishFailed: 'เผยแพร่ไม่สำเร็จ',
    freeFirstBanner: 'ประกาศแรกของคุณลงฟรี 3 เดือน ไม่ต้องใช้โค้ด — นับ 3 เดือนจากวันที่เผยแพร่',
    phoneUsed: 'เบอร์โทรนี้เคยใช้สิทธิ์ลงประกาศฟรีกับบัญชีอื่นแล้ว — เลือกแพ็กเกจเพื่อเผยแพร่',
    freeReview: 'ประกาศนี้คล้ายกับประกาศที่เคยลงฟรีจากบัญชีอื่น ทีมงานกำลังตรวจสอบสิทธิ์ลงฟรี — หรือเลือกแพ็กเกจเพื่อเผยแพร่ทันที',
    unpublish: 'นำประกาศลง — แพ็กเกจยังผูกกับประกาศนี้ วันยังนับต่อ เผยแพร่กลับได้จนครบกำหนด',
    /** confirm(). States the consequence and what happens to the slot. */
    unpublishConfirm: 'นำประกาศนี้ลงจากเว็บไซต์?\n\nประกาศจะกลับไปเป็นฉบับร่าง แพ็กเกจยังผูกกับประกาศนี้และวันยังนับต่อ กดเผยแพร่กลับได้จนครบกำหนด แพ็กเกจใช้กับประกาศอื่นไม่ได้',
    deleteConfirm: 'ลบประกาศนี้?\n\nถ้าประกาศนี้มีแพ็กเกจอยู่ แพ็กเกจจะสิ้นสุดพร้อมกัน วันที่เหลือใช้กับประกาศอื่นไม่ได้ และการต่ออายุอัตโนมัติจะถูกยกเลิก',
    delete: 'ลบ',

    // ── Slots ──
    noFreeSlot: 'ไม่มีแพ็กเกจว่าง — ซื้อแพ็กเกจเพื่อเผยแพร่',
    noFreeSlotDraft: 'ยังไม่มีแพ็กเกจว่าง — ประกาศจะถูกบันทึกเป็นฉบับร่าง',
    slotsFull: 'แพ็กเกจใช้งานครบแล้ว — เขียนประกาศเก็บเป็นฉบับร่างได้',
    freeSlots: 'แพ็กเกจว่าง',
    unusedSlot: 'ยังไม่ได้ใช้แพ็กเกจ',
    buySlots: 'ซื้อแพ็กเกจ',
    buyMoreSlots: 'ซื้อแพ็กเกจเพิ่ม',
    buyToRepublish: 'ซื้อแพ็กเกจเพื่อเผยแพร่อีกครั้ง',
    republishNote: 'ประกาศเดิมจะกลับมาเผยแพร่ทันทีหลังชำระเงิน — ข้อมูลทรัพย์สินทั้งหมดยังอยู่ครบ',
    /** alert() after saving with no free slot. Explains why it is not live. */
    savedAsDraft: 'บันทึกเป็นฉบับร่างแล้ว ✓\n\nประกาศถูกเก็บไว้ครบถ้วน แต่ยังไม่แสดงบนเว็บไซต์ เนื่องจากยังไม่มีแพ็กเกจว่าง\n1 แพ็กเกจ = เผยแพร่ได้ 1 ประกาศ — ซื้อแพ็กเกจแล้วกด "เผยแพร่" ได้ทันที ไม่ต้องกรอกใหม่',

    // ── Packages ──
    myPackages: 'แพ็กเกจของฉัน',
    noActivePackage: 'ยังไม่มีแพ็กเกจที่ใช้งานอยู่',
    buyToStart: 'ซื้อแพ็กเกจเพื่อเริ่มลงประกาศทรัพย์สินของคุณ',
    viewPackages: 'ดูแพ็กเกจ',
    active: 'ใช้งานอยู่',
    expires: 'หมดอายุ',
    expiresOn: 'หมดอายุ:',
    neverExpires: 'ไม่หมดอายุ',
    expiringSoon: 'ใกล้หมดอายุ (7 วัน)',
    renew: 'ต่ออายุ',
    extend: 'ต่ออายุประกาศ',
    stats: 'สถิติ',
    statsTitle: 'สถิติประกาศ',
    statViews: 'ผู้เข้าชม',
    statLine: 'กด LINE',
    statPhone: 'กดโทร',
    last7: '7 วัน',
    last30: '30 วัน',
    allTime: 'ทั้งหมด',
    viewsPerDay: 'ผู้เข้าชมรายวัน (30 วันล่าสุด)',
    statsNote: 'นับผู้เข้าชม 1 ครั้งต่อการเปิดดู ไม่นับบอตของเครื่องมือค้นหา เริ่มนับตั้งแต่เปิดใช้ระบบสถิติ',
    statsFailed: 'โหลดสถิติไม่สำเร็จ',
    close: 'ปิด',
    goToPayment: 'ไปชำระเงิน',

    // ── Upgrade. Money. ──
    upgrade: 'อัปเกรด',
    upgradePackage: 'อัปเกรดแพ็กเกจ',
    upgrading: 'กำลังอัปเกรด...',
    confirmUpgrade: 'ยืนยันอัปเกรด',
    upgradeFailed: 'อัปเกรดไม่สำเร็จ',
    currentlyLabel: 'ปัจจุบัน:',
    prorationNote: 'จะคิดค่าใช้จ่ายเฉพาะส่วนต่างของวันที่เหลืออยู่ในรอบปัจจุบัน (Proration) ทันทีที่ยืนยัน',

    // ── Cancel. Money. ──
    cancelling: 'กำลังยกเลิก...',
    confirmCancel: 'ยืนยันการยกเลิก?',
    confirmCancelPackage: 'ยืนยันการยกเลิกแพ็กเกจ?',
    confirmCancelBtn: 'ยืนยันยกเลิก',
    cancelFailed: 'ยกเลิกไม่สำเร็จ',
    cancelled: 'ยกเลิกแล้ว — ใช้งานถึงวันหมดอายุ',
    cancelAtPeriodEnd: 'ประกาศจะยังเผยแพร่ได้จนถึงวันหมดอายุ — ระบบจะไม่เรียกเก็บเงินรอบถัดไป',
    cancelImmediate: 'ประกาศจะหยุดการเผยแพร่ทันที และแพ็กเกจจะถูกยกเลิก การดำเนินการนี้ไม่สามารถยกเลิกได้',
    affectedListings: 'ประกาศที่ได้รับผลกระทบ',
    listingLabel: 'ประกาศ:',
    noListingNamed: 'ไม่ระบุประกาศ',

    // ── Validation ──
    needTitle: 'กรุณากรอกชื่อประกาศ',
    needPrice: 'กรุณากรอกราคาเช่า',
    needStartPrice: 'กรุณากรอกราคาเริ่มต้น',
    needPin: 'กรุณาปักหมุดตำแหน่งบนแผนที่ เพื่อให้ผู้เช่าเห็นรถไฟฟ้าใกล้เคียง',
    needRoomType: 'กรุณาเพิ่มอย่างน้อย 1 ประเภท',
    failed: 'ไม่สำเร็จ',


    // ── Composed ──
    packageNamed: (label: string) => `แพ็กเกจ ${label}`,
    unusedN: (n: number) => `ยังไม่ได้ใช้ ${n} แพ็กเกจ`,
    usedOfTotal: (used: number, total: number) => `— ใช้ ${used} จาก ${total} แพ็กเกจ`,
    daysLeft: (n: number) => `เหลือ ${n} วัน`,
    expiresWithDays: (date: string, days: number | null) =>
      `หมดอายุ: ${date}${days !== null ? ` (เหลือ ${days} วัน)` : ''}`,
    affectedN: (n: number, titles: string) => `ประกาศที่ได้รับผลกระทบ (${n}): ${titles}`,
    listingNamed: (title: string) => `ประกาศ: ${title}`,
    perDays: (n: number) => `/ ${n} วัน`,
    perMonths: (n: number) => `/ ${n} เดือน`,
    perYear: '/ ปี',
    planDesc: (months: number, images: number) =>
      `เผยแพร่ได้ ${months} เดือน · อัปโหลดรูปสูงสุด ${images} ภาพ`,
    uploadUpTo: (images: number) => `อัปโหลดรูปสูงสุด ${images} ภาพ`,
    prorationStripe: 'Stripe จะคิดค่าใช้จ่ายเฉพาะส่วนต่างของวันที่เหลืออยู่ในรอบปัจจุบัน (Proration) ทันทีที่ยืนยัน',
    toPublish: 'เพื่อเผยแพร่',
    whenReady: 'เมื่อพร้อมเผยแพร่',
    save: 'บันทึก',
    later: 'ไว้ทีหลัง',
    phoneIncomplete: 'กรุณากรอกเบอร์โทรให้ครบถ้วน',
    addPhoneTitle: 'เพิ่มเบอร์โทรติดต่อ',
    addPhoneBody: 'เพื่อให้ผู้เช่าและทีมงาน SpacesMate ติดต่อคุณได้ — ใช้เวลาไม่ถึงนาที',
    // ── Profile ──
    profileTitle: 'ข้อมูลส่วนตัว',
    contactDetails: 'ข้อมูลติดต่อ',
    profileSub: 'จัดการข้อมูลโปรไฟล์และการตั้งค่าบัญชี',
    loadingData: 'กำลังโหลดข้อมูล...',
    fullName: 'ชื่อ-นามสกุล',
    fullNamePlaceholder: 'ชื่อจริง นามสกุล',
    email: 'อีเมล',
    phone: 'เบอร์โทรศัพท์',
    saveProfile: 'บันทึกข้อมูล',
    saveOk: 'บันทึกข้อมูลสำเร็จแล้ว',
    saveFailed: 'บันทึกไม่สำเร็จ',
    emailLocked: 'ไม่สามารถเปลี่ยนอีเมลได้ในขณะนี้',
    changePassword: 'เปลี่ยนรหัสผ่าน',
    newPassword: 'รหัสผ่านใหม่',
    confirmNewPassword: 'ยืนยันรหัสผ่านใหม่',
    min8: 'อย่างน้อย 8 ตัวอักษร',
    savePassword: 'บันทึกรหัสผ่านใหม่',
    passwordOk: 'เปลี่ยนรหัสผ่านสำเร็จแล้ว',
    passwordFailed: 'เปลี่ยนรหัสผ่านไม่สำเร็จ',
    passwordTooShort: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร',
    passwordMismatch: 'รหัสผ่านไม่ตรงกัน',
    noPackageYet: 'ยังไม่มีแพ็กเกจ',
    noActivePackageProfile: 'คุณยังไม่มีแพ็กเกจที่ใช้งานอยู่',
    viewAllPackages: 'ดูแพ็กเกจทั้งหมด',

    // ── Round 7 owner dashboard ──
    edit: 'แก้ไข',
    viewListing: 'ดูหน้าประกาศ',
    takeDown: 'นำลง',
    dismiss: 'ปิด',
    noPackage: 'ยังไม่มีแพ็กเกจ',
    choosePackagePublish: 'เลือกแพ็กเกจและเผยแพร่',
    visitors: 'ยอดผู้เข้าชม',
    visitors30: 'ยอดผู้เข้าชม 30 วัน',
    allTogether: 'ทุกประกาศรวมกัน',
    onWebsiteNow: 'บนเว็บตอนนี้',
    waitingForPackage: 'รอเลือกแพ็กเกจ',
    within7: 'ภายใน 7 วัน',
    autoRenewOff: 'ไม่ต่ออายุอัตโนมัติ',
    stopAutoRenew: 'ยกเลิกต่ออายุอัตโนมัติ',
    expiringBanner: (title: string, days: number) => `${title} จะหมดอายุใน ${days} วัน ต่ออายุก่อนเพื่อไม่ให้ประกาศหลุดจากผลค้นหา`,
    pkgUntil: (label: string, date: string) => `${label} · หมดอายุ ${date}`,
    suggestedCode: 'โค้ดส่วนลดแนะนำ',
    availableNow: 'ใช้ได้ตอนนี้',
    useCodeToBuy: 'ใช้โค้ดนี้ซื้อแพ็กเกจ',
    copyCode: 'คัดลอกโค้ด',
    copied: 'คัดลอกแล้ว',
    otherCodeNote: 'มีโค้ดอื่นจากทีมงาน? กรอกได้ที่หน้าชำระเงิน',

    // ── Payment history ──
    paymentsTitle: 'ประวัติการชำระเงิน',
    paymentsSub: 'รายการชำระเงินทั้งหมดของบัญชีนี้ พร้อมใบเสร็จรับเงินจาก Stripe',
    payDate: 'วันที่',
    payItem: 'รายการ',
    payAmount: 'ยอดชำระ',
    payMethod: 'ช่องทาง',
    payStatus: 'สถานะ',
    payKindOnce: 'จ่ายครั้งเดียว',
    payKindSub: 'สมัครรายเดือน',
    payKindRenewal: 'ต่ออายุอัตโนมัติ',
    payStatusPaid: 'ชำระแล้ว',
    payStatusRefunded: 'คืนเงินแล้ว',
    payStatusPartRefunded: 'คืนเงินบางส่วน',
    payMethodCard: 'บัตร',
    payMethodPromptpay: 'พร้อมเพย์',
    viewReceipt: 'ดาวน์โหลดใบเสร็จ',
    downloadInvoicePdf: 'ใบแจ้งหนี้ PDF',
    noPayments: 'ยังไม่มีรายการชำระเงิน',
    paymentsLoadFailed: 'โหลดประวัติการชำระเงินไม่สำเร็จ ลองใหม่อีกครั้ง',
    retry: 'ลองใหม่',
    receiptNote: 'ใบเสร็จออกผ่าน Stripe โดยบริษัท เสปซเวิร์คส จำกัด หากต้องการใบเสร็จในนามบริษัท ให้เลือกซื้อในนามธุรกิจและกรอกเลขประจำตัวผู้เสียภาษีในหน้าชำระเงินของ Stripe หรือติดต่อ LINE @spacesmate',
  },

  en: {
    myListings: 'My listings',
    newListing: 'New listing',
    signOut: 'Sign out',
    website: 'Website',

    loading: 'Loading…',
    saving: 'Saving…',
    cancel: 'Cancel',
    back: 'Back',
    error: 'Something went wrong',
    days: 'days',
    months: 'months',
    year: 'year',
    slots: 'slots',
    unlimited: 'Unlimited',

    allListings: 'All listings',
    listingTable: 'Your listings',
    noListings: 'No listings yet',
    startFirst: 'Put your first property up today',
    addListing: 'Add a listing',
    colProperty: 'Property',
    colType: 'Type',
    colPrice: 'Price',
    colStatus: 'Status',
    colPackage: 'Package',
    editListing: 'Edit listing',
    saveChanges: 'Save changes',

    statusPublished: 'Live',
    statusDraft: 'Draft',
    statusPending: 'Under review',
    statusExpired: 'Paused',
    statusDisabled: 'Disabled',

    publish: 'Publish',
    publishListing: 'Publish listing',
    publishNow: 'The listing goes live on the website immediately',
    publishFailed: 'Could not publish',
    freeFirstBanner: 'Your first listing is free for 3 months, no code needed. The 3 months start when you publish it.',
    phoneUsed: 'This phone number has already had a free listing on another account. Choose a package to publish.',
    freeReview: 'This listing looks like one that already had a free listing on another account. Our team is checking it. Or choose a package to publish now.',
    unpublish: 'Take it down — the package stays with this listing and keeps counting; you can put it back up until it ends',
    /**
     * confirm(). Says what happens and what becomes of the slot, because the
     * owner is about to remove a live listing and cannot undo the click.
     */
    unpublishConfirm: 'Take this listing off the website?\n\nIt goes back to being a draft. The package stays tied to this listing and its days keep counting, so you can publish it again until the package ends. It cannot be used for another listing.',
    deleteConfirm: 'Delete this listing?\n\nIf it holds a package, the package ends with it: the remaining days cannot move to another listing, and auto-renewal is cancelled.',
    delete: 'Delete',

    noFreeSlot: 'No unused package — buy one to publish',
    noFreeSlotDraft: 'No unused package yet — the listing will be saved as a draft',
    slotsFull: 'All packages in use — you can still write listings and keep them as drafts',
    freeSlots: 'Unused packages',
    unusedSlot: 'Package not in use',
    buySlots: 'Buy a package',
    buyMoreSlots: 'Buy more packages',
    buyToRepublish: 'Buy a package to publish it again',
    republishNote: 'The listing goes live again as soon as you pay — everything you entered is still there',
    savedAsDraft: 'Saved as a draft ✓\n\nEverything you entered is kept, but it is not on the website yet because there is no unused package.\n1 package = 1 published listing. Buy a package and press "Publish" — there is nothing to fill in again.',

    myPackages: 'My packages',
    noActivePackage: 'No active package',
    buyToStart: 'Buy a package to start listing your properties',
    viewPackages: 'See packages',
    active: 'Active',
    expires: 'Expires',
    expiresOn: 'Expires:',
    neverExpires: 'Never expires',
    expiringSoon: 'Expiring soon (7 days)',
    renew: 'Renew',
    extend: 'Extend',
    stats: 'Stats',
    statsTitle: 'Listing statistics',
    statViews: 'Views',
    statLine: 'LINE taps',
    statPhone: 'Call taps',
    last7: '7 days',
    last30: '30 days',
    allTime: 'All time',
    viewsPerDay: 'Views per day (last 30 days)',
    statsNote: 'A view counts once per visit and search-engine bots are excluded. Counting started when statistics were switched on.',
    statsFailed: 'Could not load statistics',
    close: 'Close',
    goToPayment: 'Go to payment',

    upgrade: 'Upgrade',
    upgradePackage: 'Upgrade package',
    upgrading: 'Upgrading…',
    confirmUpgrade: 'Confirm upgrade',
    upgradeFailed: 'Could not upgrade',
    currentlyLabel: 'Currently:',
    /**
     * How Stripe actually bills a mid-term upgrade. "Only the difference" and
     * "charged as soon as you confirm" are both load-bearing — an owner who
     * expects a full charge, or a charge later, will dispute it.
     */
    prorationNote: 'You are charged only the difference for the days left in the current term (proration), as soon as you confirm.',

    cancelling: 'Cancelling…',
    confirmCancel: 'Confirm cancellation?',
    confirmCancelPackage: 'Cancel this package?',
    confirmCancelBtn: 'Confirm cancellation',
    cancelFailed: 'Could not cancel',
    cancelled: 'Cancelled — active until the expiry date',
    cancelAtPeriodEnd: 'Your listing stays live until the expiry date — you will not be charged for the next term.',
    cancelImmediate: 'The listing stops being published immediately and the package is cancelled. This cannot be undone.',
    affectedListings: 'Listings affected',
    listingLabel: 'Listing:',
    noListingNamed: 'No listing named',

    needTitle: 'Please enter a listing title',
    needPrice: 'Please enter a rent',
    needStartPrice: 'Please enter a starting price',
    needPin: 'Please drop a pin on the map so renters can see the nearest stations',
    needRoomType: 'Please add at least one type',
    failed: 'failed',


    packageNamed: (label: string) => `${label} package`,
    unusedN: (n: number) => `${n} packages not in use`,
    usedOfTotal: (used: number, total: number) => `— ${used} of ${total} packages in use`,
    daysLeft: (n: number) => `${n} days left`,
    expiresWithDays: (date: string, days: number | null) =>
      `Expires: ${date}${days !== null ? ` (${days} days left)` : ''}`,
    affectedN: (n: number, titles: string) => `Listings affected (${n}): ${titles}`,
    listingNamed: (title: string) => `Listing: ${title}`,
    perDays: (n: number) => `/ ${n} days`,
    perMonths: (n: number) => `/ ${n} months`,
    perYear: '/ year',
    planDesc: (months: number, images: number) =>
      `Publish for ${months} ${months === 1 ? 'month' : 'months'} · up to ${images} photos`,
    uploadUpTo: (images: number) => `Up to ${images} photos`,
    /** Named Stripe explicitly, as the Thai does — it is who takes the money. */
    prorationStripe: 'Stripe charges you only the difference for the days left in the current term (proration), as soon as you confirm.',

    toPublish: 'to publish it',
    whenReady: 'when you are ready to publish',
    save: 'Save',
    later: 'Later',
    phoneIncomplete: 'Please enter your full phone number',
    addPhoneTitle: 'Add a contact number',
    addPhoneBody: 'So tenants and the SpacesMate team can reach you — it takes less than a minute',
    profileTitle: 'Your details',
    contactDetails: 'Contact details',
    profileSub: 'Manage your profile and account settings',
    loadingData: 'Loading your details…',
    fullName: 'Full name',
    fullNamePlaceholder: 'First name and surname',
    email: 'Email',
    phone: 'Phone number',
    saveProfile: 'Save',
    saveOk: 'Saved',
    saveFailed: 'Could not save',
    emailLocked: 'Your email cannot be changed here at the moment',
    changePassword: 'Change password',
    newPassword: 'New password',
    confirmNewPassword: 'Confirm new password',
    min8: 'At least 8 characters',
    savePassword: 'Save new password',
    passwordOk: 'Password changed',
    passwordFailed: 'Could not change the password',
    passwordTooShort: 'Your password needs at least 8 characters',
    passwordMismatch: 'The two passwords do not match',
    noPackageYet: 'No package yet',
    noActivePackageProfile: 'You do not have an active package',
    viewAllPackages: 'See all packages',

    edit: 'Edit',
    viewListing: 'View listing',
    takeDown: 'Take down',
    dismiss: 'Dismiss',
    noPackage: 'No package yet',
    choosePackagePublish: 'Choose a package and publish',
    visitors: 'Visitors',
    visitors30: 'Visitors, 30 days',
    allTogether: 'All listings together',
    onWebsiteNow: 'On the website now',
    waitingForPackage: 'Waiting for a package',
    within7: 'Within 7 days',
    autoRenewOff: 'Auto-renew off',
    stopAutoRenew: 'Stop auto-renew',
    expiringBanner: (title: string, days: number) => `${title} expires in ${days} day${days === 1 ? '' : 's'}. Renew it so it stays in search results.`,
    pkgUntil: (label: string, date: string) => `${label} · expires ${date}`,
    suggestedCode: 'Suggested promo code',
    availableNow: 'Available now',
    useCodeToBuy: 'Use this code to buy a package',
    copyCode: 'Copy code',
    copied: 'Copied',
    otherCodeNote: 'Have another code from our team? Enter it at checkout.',

    paymentsTitle: 'Payment history',
    paymentsSub: 'Every payment on this account, with its Stripe receipt',
    payDate: 'Date',
    payItem: 'Item',
    payAmount: 'Amount',
    payMethod: 'Method',
    payStatus: 'Status',
    payKindOnce: 'One-time',
    payKindSub: 'Subscription',
    payKindRenewal: 'Auto-renewal',
    payStatusPaid: 'Paid',
    payStatusRefunded: 'Refunded',
    payStatusPartRefunded: 'Partly refunded',
    payMethodCard: 'Card',
    payMethodPromptpay: 'PromptPay',
    viewReceipt: 'Download receipt',
    downloadInvoicePdf: 'Invoice PDF',
    noPayments: 'No payments yet',
    paymentsLoadFailed: 'Could not load your payment history. Please try again.',
    retry: 'Try again',
    receiptNote: 'Receipts are issued through Stripe by Space Works Co., Ltd. To put your company on the receipt, choose to buy as a business and enter your tax ID on the Stripe payment page, or contact LINE @spacesmate.',
  },
} as const

export type DashStrings = (typeof DASH_T)[Locale]
