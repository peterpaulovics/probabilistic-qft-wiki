# Scope and contents

This is an overview of slop, Lean, or partially digested proofs of results in lattice models and QFT. 

This is a community maintained wiki, meaning **anybody** can edit it, with the green Edit button on the top right. The passcode is in the [QFT Zulip](https://probabilistic-qft.zulipchat.com/) channel. More detailed instructions on how to edit: [link](https://github.com/peterpaulovics/probabilistic-qft-wiki/blob/main/README.md).

Information that should be included:
- who is working on or interested in cleaning up what;
- points that would be particularly useful and interesting to understand;
- who should interested people contact with questions about the collaboration.

Coordination and discussion on [QFT Zulip](https://probabilistic-qft.zulipchat.com/).

[TOC]

# Ising and $\phi^4$ models

## ■ Ising model

### ▶ Dynamical universality in 2d

Status: [slop](https://github.com/hbchen-math/ising-fixed-point) (human verification in progress)

### ▶ Scaling limit and conformal invariance in 3d

- [slop](https://hexagonmath.org/2612.01421v1), [partial Lean](https://github.com/tzu-chen/ising-fourth-cumulant), [slop](https://hexagonmath.org/2612.02172v1) and [slop](https://hexagonmath.org/2612.02399v1).
- critical exponents [slop](https://arxiv.org/pdf/2612.27027), [slop](https://hexagonmath.org/pdf/2612.04100v2)

### ▶ 4d critical Ising

- Critical exponents $\eta$ (Theorem 14.1) and $\gamma$ including the logarithmic correction (eq. (1.1)): [slop](https://hexagonmath.org/2612.02821v1)

### ▶ Finite range Ising model

Status: slop

Results:
- IRB for finite range models in d\geq 3
- universality of bulk spin correlations in 2d
- 2-point correlation function in 4d: [slop](https://github.com/jiwoonGit/ising_phi4/tree/main/fractional_spread_out_ising_rg) Scaling limit remains to be proved.

### ▶ E8 symmetry and Zamolodchikov conjecture
[slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Exceptional%20E8%20Lie%20symmetry%20in%20the%202d%20Ising%20model)

## ■ 3d $\phi^4$
Results on the Hamiltonian construction: [slop](https://github.com/MathePhysics/General-QFT-Results-Slop/tree/main#results-on-phi4_3)

# Classical O(n) models ($n\ge 2$) 

## ■ Lee-Yang theorem for all n

Status: [slop](https://hexagonmath.org/2612.05780v2)

## ■ Second Griffiths inequality

Status: open

Attempt slops: ...

## ■ Continuity of magnetisation in $d\ge 3$

- [slop](https://hexagonmath.org/pdf/2612.09108v1), [slop](https://hexagonmath.org/pdf/2612.07648v1)

## ■ XY model

### ▶ GFF for Discrete Gaussian and other height functions in full high-temperature phase

Status: [OAI slop](https://github.com/openai/math/blob/main/preprints/BKT-universality-for-height-and-planar-spin-fields-September-24-2026/paper.pdf)

### ▶ Critical spin correlation exponent

Status: [OAI slop](https://github.com/openai/math/blob/main/preprints/The-critical-correlation-exponent-of-the-planar-XY-model-September-24-2026/paper.pdf)

### ▶ Essential singularity for mass of XY

Status: [OAI slop](https://github.com/openai/math/blob/main/preprints/Essential-Singularity-of-the-Correlation-Length-in-the-Planar-XY-Model-October-5-2026/paper.pdf)

# Blume-Capel model

## ■ Exponential decay in the ordered phase

Status: [slop](https://hexagonmath.org/2612.06288v1)

# 2d NLSM (compact symmetric target)

## ■ Exponential decay on lattice

### ▶ Noncommutative Mermin-Wagner version

Status: [slop](https://github.com/openai/math/blob/main/preprints/Exponential-decay-in-two-dimensional-classical-On-models-September-23-2026/paper.pdf) and [Lean](https://github.com/openai/math/tree/main/lean/OAI/Probability/ClassicalON)

### ▶ Stiffness renormalization version

- Section 2 of ...

## ■ Digestion

- Coordinated in NLSM channel on [Zulip](https://probabilistic-qft.zulipchat.com/).
- Weekly online meetings: Mondays 4pm Amsterdam time; Zoom link in Zulip channel.
- [Github](https://github.com/bauerscr/nlsm)

# YM

## ■ 4d YM
Different accounts:
- OpenAI: [slop and Lean](https://github.com/yang-mills-group/submissions). 
- Sussman-Alpoge: [slop](https://github.com/ethanwsussman/Yang--Mills-LLM-experiment)
- Wilson loops: [slop and partial Lean](https://github.com/MathePhysics/4D_Wilson_Loop_RG)
- ...

Independent informalizations of the OpenAI result: 
- [Humanise Yang-Mills](https://github.com/hairer/humanise-yang-mills)
- [Yang-Mills informalization](https://github.com/scottnarmstrong/yang-mills-informalization)

## ■ 3d YM
- SU(2) on the torus: [slop](https://github.com/pmaronow/3d-ym-torus). See the 5 Hexagon links in the readme to the output slop.
- Approach via forward-backward SDEs: SU(N) on torus [slop](https://stochfields.github.io/stochfieldsopedia/yang-mills-3d.html)
- Multiple results (not just 3d): [slop](https://github.com/rn9801/Yang-Mills-Slop)
- Mass gap for model with added Chern-Simons term: [slop](https://github.com/MathePhysics/General-QFT-Results-Slop/tree/main#results-on-yangmillschernsimons_3)

# Particle theories

## ■ 4d QCD

- Status: [slop](https://github.com/yang-mills-group/submissions)

## ■ 4d Chiral SU(5)

- Status: [slop](https://github.com/yang-mills-group/submissions)

## ■ 4d U(1)XSU(2)XSU(3)

- Continuum Electroweak theory coupled to QCD on 4D torus: status [slop](https://github.com/jiwoonGit/standard_model/tree/main/EWc)

## ■ 4d QED

- Triviality of 4D QED on a torus, with sufficiently small bare charge: [slop](https://github.com/jiwoonGit/standard_model). The infinite-volume limit remains open. Trajectories with growing bare charge also need to be constructed.

# 2d sine-Gordon

## ■ Mass gap up to $8\pi$

Status: [slop](https://github.com/bauerscr/sg-slop)

## ■ Marginal continuum limit and mass gap at $8\pi$

Status: [slop](https://arxiv.org/html/2611.29024v1)

## ■ Log-Sobolev inequality for massive sine-Gordon up to $8\pi$

Status: [slop](https://arxiv.org/abs/2611.01403) and [Lean](https://bitbucket.org/rolandb/radu-lean)

## ■ Log-Sobolev inequality for lattice sine-Gordon and Discrete Gaussian model

Status: [slop and Lean](https://bitbucket.org/rolandb/radu-lean)

## ■ Integrability

Status: [slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Integrability%20of%20the%20Sinh-%20and%20Sine-Gordon%20models)

## ■ Teschner conjecture/spectrum
[slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Spectrum%20of%20Sinh-Gordon%20and%20Sine-Gordon%20on%20the%20infinite%20cylinder)


# 2d sinh-Gordon

## ■ Existence of infinite volume model and mass gap for all b>0, freezing for b>1

Status: [slop and human writeup in progress](https://github.com/chrjuwebb/criticalshG)

## ■ Integrability

Status: [partial slop](https://github.com/chrjuwebb/criticalshG)

Status: [slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Integrability%20of%20the%20Sinh-%20and%20Sine-Gordon%20models)

## ■ Teschner conjecture/spectrum
[slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Spectrum%20of%20Sinh-Gordon%20and%20Sine-Gordon%20on%20the%20infinite%20cylinder)

# Hyperbolic sigma models

## ■ Arboreal gas

- Continuum limit of finite-volume model in 2d
- Exponential decay and mixing for lattice model in 2d
- Mass exponent $e^{-2\pi \beta} < m < e^{-(2\pi/3)\beta}$

## ■ Higher spin models

- n-arboreal gas representation 
- Exponential decay of correlations in 2d for $H^{2|2n}$ with $n\geq 3$ via random Schroedinger representation 


# Uncategorized results

Integrability of Affine Toda models:
[slop](https://github.com/TrishenGunaratnam/Integrable-qfts/tree/main/Integrability%20of%20Affine%20Toda%20models)
