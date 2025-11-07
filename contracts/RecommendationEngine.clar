(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HOME-DATA u101)
(define-constant ERR-INVALID-AUDIT-ID u102)
(define-constant ERR-RECOMMENDATION-NOT-FOUND u103)
(define-constant ERR-INVALID-RECOMMENDATION u104)
(define-constant ERR-NFT-NOT-OWNED u105)
(define-constant ERR-INVALID-SAVINGS u106)
(define-constant ERR-AUDIT-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-INVALID-PRIORITY u109)
(define-constant ERR-INVALID-CATEGORY u110)

(define-data-var next-audit-id uint u0)
(define-data-var authority-contract (optional principal) none)
(define-data-var min-savings-threshold uint u100)
(define-data-var max-recommendations uint u10)

(define-map audits
  uint
  {
    user: principal,
    home-size: uint,
    appliance-count: uint,
    energy-usage: uint,
    location: (string-utf8 100),
    timestamp: uint,
    status: bool
  }
)

(define-map recommendations
  uint
  {
    audit-id: uint,
    description: (string-utf8 200),
    category: (string-utf8 50),
    estimated-savings: uint,
    priority: uint,
    timestamp: uint,
    implemented: bool
  }
)

(define-read-only (get-audit (audit-id uint))
  (map-get? audits audit-id)
)

(define-read-only (get-recommendation (rec-id uint))
  (map-get? recommendations rec-id)
)

(define-read-only (get-audit-count)
  (ok (var-get next-audit-id))
)

(define-private (validate-home-size (size uint))
  (if (and (> size u0) (<= size u10000))
      (ok true)
      (err ERR-INVALID-HOME-DATA))
)

(define-private (validate-appliance-count (count uint))
  (if (<= count u50)
      (ok true)
      (err ERR-INVALID-HOME-DATA))
)

(define-private (validate-energy-usage (usage uint))
  (if (> usage u0)
      (ok true)
      (err ERR-INVALID-HOME-DATA))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-HOME-DATA))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-description (desc (string-utf8 200)))
  (if (and (> (len desc) u0) (<= (len desc) u200))
      (ok true)
      (err ERR-INVALID-RECOMMENDATION))
)

(define-private (validate-savings (savings uint))
  (if (>= savings (var-get min-savings-threshold))
      (ok true)
      (err ERR-INVALID-SAVINGS))
)

(define-private (validate-priority (priority uint))
  (if (<= priority u5)
      (ok true)
      (err ERR-INVALID-PRIORITY))
)

(define-private (validate-category (category (string-utf8 50)))
  (if (or (is-eq category "lighting") (is-eq category "insulation") (is-eq category "appliances") (is-eq category "hvac"))
      (ok true)
      (err ERR-INVALID-CATEGORY))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-min-savings-threshold (threshold uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> threshold u0) (err ERR-INVALID-SAVINGS))
    (var-set min-savings-threshold threshold)
    (ok true)
  )
)

(define-public (submit-audit
  (home-size uint)
  (appliance-count uint)
  (energy-usage uint)
  (location (string-utf8 100))
  (nft-id uint)
)
  (let (
        (audit-id (var-get next-audit-id))
        (caller tx-sender)
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-home-size home-size))
    (try! (validate-appliance-count appliance-count))
    (try! (validate-energy-usage energy-usage))
    (try! (validate-location location))
    (asserts! (is-nft-owned caller nft-id) (err ERR-NFT-NOT-OWNED))
    (map-set audits audit-id
      {
        user: caller,
        home-size: home-size,
        appliance-count: appliance-count,
        energy-usage: energy-usage,
        location: location,
        timestamp: block-height,
        status: true
      }
    )
    (var-set next-audit-id (+ audit-id u1))
    (print { event: "audit-submitted", id: audit-id })
    (ok audit-id)
  )
)

(define-private (is-nft-owned (user principal) (nft-id uint))
  (contract-call? .NFTAccess is-owner user nft-id)
)

(define-public (generate-recommendation
  (audit-id uint)
  (description (string-utf8 200))
  (category (string-utf8 50))
  (estimated-savings uint)
  (priority uint)
)
  (let (
        (audit (map-get? audits audit-id))
        (rec-id (var-get next-audit-id))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some audit) (err ERR-AUDIT-NOT-FOUND))
    (asserts! (is-eq (get user audit) tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-description description))
    (try! (validate-category category))
    (try! (validate-savings estimated-savings))
    (try! (validate-priority priority))
    (asserts! (<= (len (filter-recommendations audit-id)) (var-get max-recommendations)) (err ERR-INVALID-RECOMMENDATION))
    (map-set recommendations rec-id
      {
        audit-id: audit-id,
        description: description,
        category: category,
        estimated-savings: estimated-savings,
        priority: priority,
        timestamp: block-height,
        implemented: false
      }
    )
    (print { event: "recommendation-generated", id: rec-id })
    (ok rec-id)
  )
)

(define-private (filter-recommendations (audit-id uint))
  (filter (lambda (rec-id rec) (is-eq (get audit-id rec) audit-id)) (map-get? recommendations)))

(define-public (mark-recommendation-implemented (rec-id uint))
  (let (
        (rec (map-get? recommendations rec-id))
      )
    (asserts! (is-some rec) (err ERR-RECOMMENDATION-NOT-FOUND))
    (asserts! (is-some (map-get? audits (get audit-id rec))) (err ERR-AUDIT-NOT-FOUND))
    (asserts! (is-eq (get user (map-get? audits (get audit-id rec))) tx-sender) (err ERR-NOT-AUTHORIZED))
    (map-set recommendations rec-id
      (merge rec { implemented: true, timestamp: block-height })
    )
    (print { event: "recommendation-implemented", id: rec-id })
    (ok true)
  )
)