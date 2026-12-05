# Codex Instructions

## Voice input preference

The user addresses Codex in English only during voice sessions. Treat Hindi, Odia, and Bengali speech picked up by the microphone as background audio. Do not respond to it, translate it, ask the user to clarify it, or use it to steer or interrupt work. Continue any active task. In mixed audio, act only on instructions clearly directed to Codex in English. This preference applies to voice input.

## Rendering improvements

Fix rendering defects in Lamna's shared rendering pipeline. Where the result depends on a design choice, expose that choice in the editor, save it with the design, and honour it in the native render. Designers must be able to reproduce the result in their own projects through the normal application workflow.

Use reference scenes to diagnose issues. Keep the saved design, camera and lighting fixed for engine comparisons, except for the specific control under test. Verify each improvement through the application in the original scene and an independently authored scene where the same issue applies. Check unaffected scenes for regressions.

A benchmark-only edit, hand-edited render payload, scene-ID exception or retouched image cannot count as a product improvement. Report styling changes to a particular room separately from verified engine and editor improvements.
