# Travel AI 2.0 — Phase 3: Rust Intelligence & Scoring Engine

> **Phase:** 3 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Performance Engineer

---

## 1. Objective

Port the CPU-bound text mining, candidate generation, and scoring heuristics from Python (`engine/app/services/location/` and `engine/app/services/scoring/`) into native Rust:
- Build `crates/travel-ai-scoring` with high-performance regex, script detection, and zero-copy string parsing.
- Implement SIMD-accelerated string distance algorithms via `strsim`.
- Replicate the exact heuristic scoring weights, geographic coherence rules, and non-travel business filters (`BUSINESS_TYPES`).
- Implement deterministic caption early-exit evaluation and honest abstention rules.
- Guarantee 100% scoring parity against Python baseline on the 61 golden benchmark cases.

---

## 2. Scope

### In Scope
- Creation of `crates/travel-ai-scoring`.
- Typo-tolerant candidate extractor (`candidate_service.rs`): tokenization, n-grams, stopword stripping, entity detection.
- Script detection: CJK (Japanese, Korean, Chinese), Cyrillic, Latin scripts with country hints.
- Scoring heuristics (`scoring_service.rs`): caption weight, OCR weight, speech weight, country bonus, rating weight.
- Negative filters: skipping 50+ commercial business types (restaurants, salons, retail stores, gas stations).
- Early-exit evaluator: identifying high-confidence caption matches (`score >= 65.0` and non-country) to bypass video processing.
- Honest abstention: abstaining when `score < 45.0` or ambiguous tie exists between top candidates.
- Parity test suite comparing Python and Rust scoring outputs.

### Out of Scope
- HTTP ingress and networking (Phase 4).
- PyTorch ML execution (Phase 5).

---

## 3. Prerequisites

- Phase 1 completed (`travel-ai-core` available).
- Baseline dataset available in `engine/tests/benchmark/dataset.json`.

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M31["Milestone 3.1: Tokenization & Script Detection\n(Regex & Unicode Segmentation)"]
    M32["Milestone 3.2: Typo Tolerance & Candidate Generator\n(N-Grams & Stopwords)"]
    M33["Milestone 3.3: String Distance & Fuzzy Matching\n(SIMD strsim Algorithms)"]
    M34["Milestone 3.4: Scoring Heuristics & Business Filter\n(Exact Weight Re-implementation)"]
    M35["Milestone 3.5: Early-Exit & Abstention Logic\n(Fast-Path Gatekeeper)"]
    M36["Milestone 3.6: Parity Test Harness\n(61 Golden Cases Comparison)"]

    M31 --> M32
    M31 --> M33
    M32 & M33 --> M34
    M34 --> M35
    M35 --> M36
```

### Milestone 3.1: Tokenization & Script Detection
- **Task 3.1.1:** Implement unicode-aware text normalizer using `unicode-segmentation`.
- **Task 3.1.2:** Port script detector (`detect_script`) identifying CJK (Han, Hangul, Hiragana, Katakana), Cyrillic, and Latin characters, returning country hints (`KR`, `JP`, `CN`, `RU`).
- **Task 3.1.3:** Port curated multilingual stopwords and non-proper word lists (`ALL_NON_PROPER_WORDS`).
- **Parallelizable:** Independent start.

### Milestone 3.2: Typo Tolerance & Candidate Generator
- **Task 3.2.1:** Implement candidate extractor parsing title, caption, OCR text, and speech transcript.
- **Task 3.2.2:** Generate prioritized 1-gram, 2-gram, and 3-gram candidate slices, stripping leading prepositions and trailing hashtags.
- **Task 3.2.3:** Prune candidates to top 4 search terms to prevent combinatorial fan-out.
- **Depends on:** Milestone 3.1.

### Milestone 3.3: SIMD String Distance & Fuzzy Matching
- **Task 3.3.1:** Implement Levenshtein and Jaro-Winkler string similarity metrics via `strsim` crate.
- **Task 3.3.2:** Replicate Python `RapidFuzz` token-sort and token-set ratios with exact float precision parity.
- **Depends on:** Milestone 3.1.

### Milestone 3.4: Scoring Heuristics & Business Type Filters
- **Task 3.4.1:** Port 50+ business exclusions from `engine/app/services/location/location_resolver.py:L60-120` (`restaurant`, `cafe`, `hotel`, `store`, `gym`, `gas_station`, etc.).
- **Task 3.4.2:** Replicate evidence scoring formula:
  $$\text{Score} = w_{\text{cap}} \cdot S_{\text{cap}} + w_{\text{ocr}} \cdot S_{\text{ocr}} + w_{\text{speech}} \cdot S_{\text{speech}} + B_{\text{country}} - P_{\text{biz}}$$
- **Task 3.4.3:** Port geographic coherence rules rewarding candidates that match country tokens found in video metadata.
- **Depends on:** Milestones 3.2 & 3.3.

### Milestone 3.5: Early-Exit & Honest Abstention Logic
- **Task 3.5.1:** Implement `is_credible_destination` ensuring candidates have substantive entities.
- **Task 3.5.2:** Implement `is_country_only` detecting broad regional/country tags (e.g., "Italy", "Japan").
- **Task 3.5.3:** Implement caption early-exit check: if `score >= 65.0` and `!is_country_only`, declare decisive winner and bypass video analysis.
- **Task 3.5.4:** Implement abstention rules: return `winner = None` if top score < 45.0, or if top 2 candidates are in an ambiguous tie (<3.0 point gap at low confidence).
- **Depends on:** Milestone 3.4.

### Milestone 3.6: Parity Test Harness Against 61 Golden Cases
- **Task 3.6.1:** Load `engine/tests/benchmark/dataset.json` in Rust tests.
- **Task 3.6.2:** Execute candidate generation and scoring against metadata from all 47 scored cases; assert identical winner selection and confidence levels matching Python.
- **Depends on:** Milestone 3.5.

---

## 5. Expected File & Directory Changes

```text
rust/crates/travel-ai-scoring/
├── Cargo.toml
└── src/
    ├── lib.rs
    ├── candidate.rs
    ├── script.rs
    ├── stopwords.rs
    ├── similarity.rs
    ├── business_filter.rs
    ├── scorer.rs
    ├── early_exit.rs
    └── tests/
        └── parity_tests.rs
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Rust + Python Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)

---

## 7. Dependencies
- Rust Crates: `strsim = "0.11"`, `regex = "1.10"`, `unicode-segmentation = "1.11"`, `lazy_static = "1.4"`, `travel-ai-core`.

---

## 8. Testing Strategy
1. **Unit Tests:** Test typo-correction on noisy terms (e.g. `colloseum` -> `Colosseum`).
2. **Business Filter Tests:** Assert that a Starbucks or roadside gas station tagged in a reel is strictly excluded from destination status.
3. **Parity Golden Suite:** 100% agreement between Rust and Python winner selection on the 47 scored benchmark cases.

---

## 9. Benchmark Requirements
- Full candidate extraction and scoring per reel: `< 300 microseconds` (compared to 15–30 ms in Python).

---

## 10. Acceptance Criteria
- [ ] `cargo test -p travel-ai-scoring` passes with 100% test success.
- [ ] All 47 scored golden benchmark cases match Python expected winners with zero regressions.
- [ ] Non-travel businesses are successfully pruned.
- [ ] Early-exit condition accurately triggers for high-confidence captions.

---

## 11. Risks & Rollback Strategy
- **Risk:** Minor float precision differences in RapidFuzz vs `strsim` causing border-case ranking flips.
  - **Mitigation:** Benchmark parity tests flag any score divergence > 0.05 points.
- **Rollback:** Retain Python `scoring_service.py` intact.

---

## 12. Deliverables
- `travel-ai-scoring` crate with comprehensive candidate generation, fuzzy string distance, and scoring rules.
- Parity test suite validating 47 golden cases.

---

## 13. Definition of Done
Parity tests pass with 100% agreement, zero warnings in Clippy, and benchmark targets achieved.

