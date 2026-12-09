# Codex Instructions

## Voice input preference

The user addresses Codex in English only during voice sessions. Treat Hindi, Odia, and Bengali speech picked up by the microphone as background audio. Do not respond to it, translate it, ask the user to clarify it, or use it to steer or interrupt work. Continue any active task. In mixed audio, act only on instructions clearly directed to Codex in English. This preference applies to voice input.

## Rendering improvements

Fix rendering defects in Lamna's shared rendering pipeline. Where the result depends on a design choice, expose that choice in the editor, save it with the design, and honour it in the native render. Designers must be able to reproduce the result in their own projects through the normal application workflow.

Use reference scenes to diagnose issues. Keep the saved design, camera and lighting fixed for engine comparisons, except for the specific control under test. Verify each improvement through the application in the original scene and an independently authored scene where the same issue applies. Check unaffected scenes for regressions.

Treat physically credible light transport as part of render quality. When diagnosing glare, shadows, or reflections, use controlled renders to check the light source, surface response, and expected light path. Preserve believable highlights and reflections while reducing unintended washout.

Use the approved studio V-Ray portfolio references as the 10/10 visual anchor for the active benchmark, alongside the user-supplied wardrobe images for wardrobe layout and glazed joinery. The scene mapping and 6.673214285714287 baseline are in `C:/InterioFlow/lamna-render-goal/128-reference-quality-benchmark/locked/vray-production-scorecard.json`. Compare each Lamna still directly with its mapped references using the established weights for lighting and exposure (30%), materials and detail (25%), reflections and transmission (20%), composition and asset fidelity (15%), and noise and edges (10%). Report scores against earlier reference sets as historical. The target is an unrounded 9.0/10 across seven scenes and eight fresh native stills. The supplied reference originals and their SHA-256 manifest are in `C:/InterioFlow/lamna-render-goal/reference-anchor`.

A benchmark-only edit, hand-edited render payload, scene-ID exception or retouched image cannot count as a product improvement. Report styling changes to a particular room separately from verified engine and editor improvements.

At each verified rendering milestone, commit and push the scoped product changes to Git. Keep unrelated working changes and local benchmark artifacts out of the commit. Record the pushed commit and supporting verification with the milestone.

## Candid reporting

Give the user direct, evidence-based assessments. Lead with the actual result, including failures and gaps. Clearly distinguish verified findings, estimates, and unknowns. State the benchmark and its limitations before claiming a quality score, improvement, or parity. Never soften an unfavorable result or imply that unrun checks passed.
