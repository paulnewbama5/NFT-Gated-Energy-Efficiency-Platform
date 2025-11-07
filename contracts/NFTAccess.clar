(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-NFT-ID u101)
(define-constant ERR-NFT-ALREADY-MINTED u102)
(define-constant ERR-NFT-NOT-FOUND u103)
(define-constant ERR-INVALID-TIER u104)
(define-constant ERR-MAX-NFTS-EXCEEDED u105)
(define-constant ERR-INVALID-AMOUNT u106)
(define-constant ERR-INVALID-RECIPIENT u107)
(define-constant ERR-TRANSFER-NOT-ALLOWED u108)
(define-constant ERR-INVALID-MINT-FEE u109)

(define-data-var next-nft-id uint u0)
(define-data-var max-nfts uint u1000)
(define-data-var mint-fee uint u1000)
(define-data-var authority-contract (optional principal) none)
(define-data-var treasury principal tx-sender)

(define-map nfts
  uint
  {
    owner: principal,
    tier: (string-utf8 20),
    minted-at: uint,
    active: bool
  }
)

(define-map user-nft-count
  principal
  uint
)

(define-read-only (get-nft (nft-id uint))
  (map-get? nfts nft-id)
)

(define-read-only (get-user-nft-count (user principal))
  (default-to u0 (map-get? user-nft-count user))
)

(define-read-only (get-next-nft-id)
  (ok (var-get next-nft-id))
)

(define-read-only (is-owner (user principal) (nft-id uint))
  (match (map-get? nfts nft-id)
    nft (ok (is-eq (get owner nft) user))
    (err ERR-NFT-NOT-FOUND)
  )
)

(define-private (validate-tier (tier (string-utf8 20)))
  (if (or (is-eq tier "basic") (is-eq tier "premium"))
      (ok true)
      (err ERR-INVALID-TIER))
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

(define-private (validate-nft-id (nft-id uint))
  (if (< nft-id (var-get next-nft-id))
      (ok true)
      (err ERR-INVALID-NFT-ID))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-mint-fee (fee uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-amount fee))
    (var-set mint-fee fee)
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

(define-public (mint-nft (tier (string-utf8 20)))
  (let (
        (nft-id (var-get next-nft-id))
        (caller tx-sender)
        (current-count (get-user-nft-count caller))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (< nft-id (var-get max-nfts)) (err ERR-MAX-NFTS-EXCEEDED))
    (try! (validate-tier tier))
    (asserts! (is-none (map-get? nfts nft-id)) (err ERR-NFT-ALREADY-MINTED))
    (try! (stx-transfer? (var-get mint-fee) caller (var-get treasury)))
    (map-set nfts nft-id
      {
        owner: caller,
        tier: tier,
        minted-at: block-height,
        active: true
      }
    )
    (map-set user-nft-count caller (+ current-count u1))
    (var-set next-nft-id (+ nft-id u1))
    (print { event: "nft-minted", id: nft-id, tier: tier, owner: caller })
    (ok nft-id)
  )
)

(define-public (transfer-nft (nft-id uint) (recipient principal))
  (let (
        (nft (map-get? nfts nft-id))
      )
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some nft) (err ERR-NFT-NOT-FOUND))
    (asserts! (is-eq (get owner nft) tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-recipient recipient))
    (asserts! (get active nft) (err ERR-TRANSFER-NOT-ALLOWED))
    (map-set nfts nft-id
      (merge nft { owner: recipient })
    )
    (map-set user-nft-count tx-sender (- (get-user-nft-count tx-sender) u1))
    (map-set user-nft-count recipient (+ (get-user-nft-count recipient) u1))
    (print { event: "nft-transferred", id: nft-id, new-owner: recipient })
    (ok true)
  )
)

(define-public (deactivate-nft (nft-id uint))
  (let (
        (nft (map-get? nfts nft-id))
      )
    (asserts! (is-some nft) (err ERR-NFT-NOT-FOUND))
    (asserts! (is-eq (get owner nft) tx-sender) (err ERR-NOT-AUTHORIZED))
    (map-set nfts nft-id
      (merge nft { active: false })
    )
    (print { event: "nft-deactivated", id: nft-id })
    (ok true)
  )
)