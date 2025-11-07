(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-AMOUNT u101)
(define-constant ERR-INVALID-RECIPIENT u102)
(define-constant ERR-INSUFFICIENT-BALANCE u103)
(define-constant ERR-INVALID-SUPPLY u104)
(define-constant ERR-TRANSFER-NOT-ALLOWED u105)
(define-constant ERR-INVALID-MINT-RATE u106)
(define-constant ERR-INVALID-BURN-ID u107)
(define-constant ERR-ALREADY-LOCKED u108)
(define-constant ERR-INVALID-LOCK-AMOUNT u109)

(define-data-var total-supply uint u1000000)
(define-data-var mint-rate uint u100)
(define-data-var authority-contract (optional principal) none)
(define-data-var treasury principal tx-sender)
(define-data-var token-locked bool false)

(define-map balances
  principal
  uint
)

(define-map locked-tokens
  uint
  {
    owner: principal,
    amount: uint,
    unlock-height: uint
  }
)

(define-read-only (get-balance (user principal))
  (default-to u0 (map-get? balances user))
)

(define-read-only (get-total-supply)
  (ok (var-get total-supply))
)

(define-read-only (get-locked-tokens (lock-id uint))
  (map-get? locked-tokens lock-id)
)

(define-read-only (get-token-info)
  (ok {
    total-supply: (var-get total-supply),
    mint-rate: (var-get mint-rate),
    treasury: (var-get treasury),
    locked: (var-get token-locked)
  })
)

(define-private (validate-amount (amount uint))
  (if (> amount u0)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-recipient (recipient principal))
  (if (not (is-eq recipient 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-INVALID-RECIPIENT))
)

(define-private (validate-supply (supply uint))
  (if (> supply u0)
      (ok true)
      (err ERR-INVALID-SUPPLY))
)

(define-private (validate-mint-rate (rate uint))
  (if (> rate u0)
      (ok true)
      (err ERR-INVALID-MINT-RATE))
)

(define-private (validate-lock-amount (amount uint) (balance uint))
  (if (and (> amount u0) (<= amount balance))
      (ok true)
      (err ERR-INVALID-LOCK-AMOUNT))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-mint-rate (rate uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-mint-rate rate))
    (var-set mint-rate rate)
    (ok true)
  )
)

(define-public (set-treasury (new-treasury principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-recipient new-treasury))
    (var-set treasury new-treasury)
    (ok true)
  )
)

(define-public (lock-tokens)
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (var-get token-locked)) (err ERR-ALREADY-LOCKED))
    (var-set token-locked true)
    (print { event: "tokens-locked" })
    (ok true)
  )
)

(define-public (mint-tokens (amount uint) (recipient principal))
  (let (
        (current-supply (var-get total-supply))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (var-get token-locked)) (err ERR-TRANSFER-NOT-ALLOWED))
    (try! (validate-amount amount))
    (try! (validate-recipient recipient))
    (asserts! (<= amount (var-get mint-rate)) (err ERR-INVALID-AMOUNT))
    (map-set balances recipient (+ (get-balance recipient) amount))
    (var-set total-supply (+ current-supply amount))
    (print { event: "tokens-minted", amount: amount, recipient: recipient })
    (ok true)
  )
)

(define-public (transfer-tokens (amount uint) (recipient principal))
  (let (
        (sender-balance (get-balance tx-sender))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-amount amount))
    (try! (validate-recipient recipient))
    (asserts! (<= amount sender-balance) (err ERR-INSUFFICIENT-BALANCE))
    (map-set balances tx-sender (- sender-balance amount))
    (map-set balances recipient (+ (get-balance recipient) amount))
    (print { event: "tokens-transferred", amount: amount, recipient: recipient })
    (ok true)
  )
)

(define-public (lock-user-tokens (amount uint) (unlock-height uint))
  (let (
        (sender-balance (get-balance tx-sender))
        (lock-id (var-get total-supply))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-amount amount))
    (try! (validate-lock-amount amount sender-balance))
    (asserts! (> unlock-height block-height) (err ERR-INVALID-AMOUNT))
    (map-set balances tx-sender (- sender-balance amount))
    (map-set locked-tokens lock-id
      {
        owner: tx-sender,
        amount: amount,
        unlock-height: unlock-height
      }
    )
    (print { event: "tokens-locked", lock-id: lock-id, amount: amount })
    (ok lock-id)
  )
)

(define-public (unlock-tokens (lock-id uint))
  (let (
        (lock (map-get? locked-tokens lock-id))
      )
    (asserts! (is-some lock) (err ERR-INVALID-BURN-ID))
    (asserts! (is-eq (get owner lock) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (>= block-height (get unlock-height lock)) (err ERR-TRANSFER-NOT-ALLOWED))
    (map-set balances tx-sender (+ (get-balance tx-sender) (get amount lock)))
    (map-delete locked-tokens lock-id)
    (print { event: "tokens-unlocked", lock-id: lock-id })
    (ok true)
  )
)