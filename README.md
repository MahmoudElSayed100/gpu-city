# GPU City

**A small city where the buildings are GPUs and the road is the network between them.** Run it, schedule two GPUs yourself, and see why the traffic of pipeline-parallel training is worth simulating.

**[Open the city](https://elsayed.engineer/gpu-city/)** (made for phones, works offline after the first visit)

![Two GPUs train in 1F1B order while the timeline follows](docs/gpu-city.gif)

## What it explains

A large AI model can be split over several GPUs. Each GPU sends its results (activations) to the next one, and receives corrections (gradients) back. This is pipeline parallelism, and every GPU spends part of its time waiting for data from its neighbours.

[SimAI](https://github.com/aliyun/SimAI) simulates the training of large models. In its open-source version, pipeline traffic is not simulated: [a formula](https://github.com/aliyun/SimAI/blob/a57d765c5478f319c5f5ab6fdc53f9cc7f461743/astra-sim-alibabacloud/astra-sim/workload/Layer.cc#L734-L737) estimates its cost. The goal of the university project behind this page is to add the real traffic to the ns-3 simulation, in the 1F1B order used by Megatron. GPU City is its interactive companion.

| Section | What you do |
| --- | --- |
| The city | Watch activations drive forward and gradients drive back |
| Be the scheduler | Give two GPUs their jobs, then compare your schedule with 1F1B |
| Change the training | Move the micro-batches, network speed and number of GPUs, on an exact timeline |
| Formula or reality? | See what the formula leaves out, and what will be measured |
| The project | Goal, method and milestones |

## The point many explanations miss

In the ideal case, 1F1B is **not faster** than running all forward passes first. Both finish together, with the same idle share of (p − 1) / (m + p − 1) for p GPUs and m micro-batches. What 1F1B saves is **memory**: a GPU holds the activations of at most p micro-batches instead of all m. The game is built around that trade-off, and with a real network the page shows that 1F1B can take longer, or sometimes less.

The Megatron-LM paper writes the same idle time as (p − 1) / m, because it divides by the ideal compute time instead of the total time. For 2 GPUs and 4 micro-batches that is 25%, and 20% of the total.

## The model

[`src/engine/pipeline.ts`](src/engine/pipeline.ts) is a small, exact and deterministic scheduler with no interface code.

- One job at a time per GPU, with the real dependencies between forward and backward passes.
- A transfer occupies its road for size / bandwidth, plus latency. Each direction carries one message at a time.
- Activations are held from the start of a forward pass to the end of its backward pass.
- A GPU keeps computing while it sends.

It leaves out packets, congestion, other traffic, and tensor and data parallelism. Its durations are example values. **It is a teaching model, and its numbers are not SimAI results.** Results from the real simulation will be added when they exist.

The tests check it against sequences written by hand, against the control flow of Megatron-LM's [`forward_backward_pipelining_without_interleaving`](https://github.com/NVIDIA/Megatron-LM/blob/7f43ebe0ac7100555ef19819da4d66d4ea14038d/megatron/core/pipeline_parallel/schedules.py), and against the formulas above. For the game, they play every possible round and confirm that no order is as fast as 1F1B with less memory.

## Present it

Open the page with [`?present`](https://elsayed.engineer/gpu-city/?present), or press **P**. Text, city and timeline grow to be read from the back of a room.

| Key | Action |
| --- | --- |
| ← → or a presentation remote | Previous or next step |
| 1 to 5 | Jump to a step |
| Space | Play or pause, and show 1F1B on step 2 |
| A S K L | Forward and backward on GPU 1 and GPU 2 |
| R, Q, D, F, Esc | Reset, QR code, light or dark, full screen, leave |

## Run it

Needs Node 22.

```bash
npm install
npm run dev            # development server
npm test               # the model and the game
npm run build          # dist/, with the offline service worker
npm run build:offline  # dist-offline/index.html, one file that opens without a server
npm run e2e            # browser tests on the built site
```

TypeScript, a 2D canvas and SVG, without a framework. The look comes from the design kit of [elsayed.engineer](https://elsayed.engineer), copied unchanged into `src/kit`: outside presenter mode, press **T** for its terminal and try `run`, `1f1b`, `present` or `qr`. No server, no account and no tracking. Milestones live in [`src/data/project.json`](src/data/project.json).

## Credits

- **SimAI**: X. Wang et al., [NSDI 2025](https://www.usenix.org/conference/nsdi25/presentation/wang-xizheng-simai)
- **1F1B in Megatron-LM** (PipeDream-Flush): D. Narayanan et al., [2021](https://arxiv.org/abs/2104.04473)
- **GPipe**, all forward first: Y. Huang et al., [2019](https://arxiv.org/abs/1811.06965)
- **ASTRA-sim 2.0**: W. Won et al., [2023](https://arxiv.org/abs/2303.14006), and **[ns-3](https://www.nsnam.org/)**

Smooth scrolling by [Lenis](https://github.com/darkroomengineering/lenis) (MIT). Space Grotesk and JetBrains Mono under the SIL Open Font License.

This page is not affiliated with these projects. Code under the [MIT license](LICENSE).
