# Metric (Immunefi) – Audit Oturumu 2026-11-29

**Sonuç:** Raporlanabilir yeni bulgu yok. Tüm adaylar ya bilinen/acknowledged ya da dokümante tasarım.

Hedef: https://immunefi.com/bug-bounty/metric/ (max $500k, KYC yok, local-fork PoC zorunlu)
Repolar: Metricxyz/pool-contracts, periphery-contracts, oracle-contracts (HEAD, Kasım 2026)

## Denenen açılar

| # | Açı | Sonuç |
|---|---|---|
| 1 | Manuel review: router, payments, ExternalSwap, LiquidityAdder, core pool, LiquidityLib, SwapMath | Temiz |
| 2 | Oracle yazma yolları: LazerConsumer/PythOracle, ChainlinkOracle, CompressedOracle (storage collision, pusher delegation) | Temiz |
| 3 | Provider'lar: AnchoredPriceProvider, PriceProvider, MultiplierOracle, factory access control | Temiz |
| 4 | Audit tag ↔ HEAD yorumsuz kod diff'i (`stripdiff.py`) | Pool: kozmetik. Oracle: MultiplierOracle ailesi audit sonrası; riski dokümante |
| 5 | Zincirdeki bytecode ↔ repo (ETH, 5 kontrat, `eth_getCode`) | Hepsi HEAD ile aynı (fark yalnız metadata) |
| 6 | Decimals uyuşmazlığı fuzz (6/18, 18/6, 6/6, 8/18) | PASS (50k run) |
| 7 | Saldırgan LP+trader sekans fuzz (sabit oracle), küçük pool ve current-bin sahibi varyantları | PASS |
| 8 | LP her koşulda çıkabilir mi (oracle, fee, collectFees, pause) | PASS (50k run), tam çıkışta binTotals = 0 |
| 9 | Varyant analizi (5 audit raporu: H-1, M-3, M-4, M-5, M-9, Zellic 3.x) | Fix'ler tam; varyant yok |
| 10 | Güncel exploit sınıfları: solc TSTORE Poison, SIR.trading, Fatal Residue, Balancer/Bunni rounding | Uygulanmıyor (transient keyword yok; 0.8.35; callback isPool+transient bağlı) |
| 11 | Halmos symbolic (SwapMath) | Container memory'si yetmedi (solver OOM). Yerine 300k-run pure fuzz |

## Bilinen kayıtlarla eşleşen gözlemler (gönderilmemeli)

- PriceVelocityGuard `beforeSwap` override'ında `onlyPool` yok → state `msg.sender`'a keyed, etkisi yok (= Sherlock L-18).
- `register()` ödeyen blacklist'i temizliyor (= L-29, ACKNOWLEDGED).
- Chainlink `expiresAt` kontrol edilmiyor (= Zellic 3.2, ACKNOWLEDGED).
- MultiplierOracle: küçük pending multiplier değişimi erken uygulanıyor (NatSpec + docs'ta dokümante).
- MultiplierOracle: kayıt underlying'e keyed (tek ücret → tüm multiplier feed'leri). Fon etkisi yok.
- In-bin path dependency: sıfır fee + tutarsız bin state'inde ~4.8 ppm round-trip kârı → `docs/SwapMath.md` "Fee Sizing" + contest known-issues.

## Testleri çalıştırma

```bash
git clone --recursive https://github.com/Metricxyz/pool-contracts && cd pool-contracts
cp ../audit/metric-2026-11-29/tests/Audit.*.t.sol test/
mkdir -p test/halmos && cp ../audit/metric-2026-11-29/tests/SwapMath*.t.sol test/halmos/
forge test --match-path 'test/Audit.*' --fuzz-runs 20000
```
