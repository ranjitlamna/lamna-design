"""Replay the frozen 22-room suite against a renderer snapshot without altering its baseline."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess


def digest(file: Path) -> str:
    return hashlib.sha256(file.read_bytes()).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", type=Path, help="Directory containing baseline-manifest.json and frozen scenes")
    parser.add_argument("blender", type=Path, help="Blender executable")
    parser.add_argument("output", type=Path, help="A new directory for the candidate renders")
    parser.add_argument("--worker", type=Path, default=Path(__file__).resolve().parents[2] / "scripts/blender-render.py")
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--validate-only", action="store_true", help="Verify the baseline without rendering")
    args = parser.parse_args()

    manifest = json.loads((args.suite / "baseline-manifest.json").read_text(encoding="utf-8"))
    cases = manifest["scenes"]
    if len(cases) != 22 or len({case["slug"] for case in cases}) != 22:
        parser.error("The baseline manifest must contain 22 unique completed scenes.")
    for case in cases:
        directory = args.suite / case["slug"]
        if digest(directory / "scene.json") != case["sceneSha256"] or digest(directory / "baseline.png") != case["imageSha256"]:
            parser.error(f"The frozen baseline changed for {case['slug']}.")

    if args.validate_only:
        print(f"Verified {len(cases)} frozen scenes and baseline images.")
        return

    output = args.output.resolve()
    output.mkdir(parents=True)
    snapshot = output / "worker.py"
    shutil.copyfile(args.worker, snapshot)
    harness = Path(__file__).with_name("locked-cycles-ab.py").resolve()
    environment = dict(os.environ, LAMNA_AB_SOURCE=str(snapshot), BLENDER_USE_CYCLES="1", BLENDER_CYCLES_DEVICE="CPU")
    results = []
    for case in cases:
        name = case["slug"]
        scene = (args.suite / name / "scene.json").resolve()
        still = output / f"{name}.png"
        with (output / f"{name}.log").open("w", encoding="utf-8") as log:
            subprocess.run(
                [str(args.blender.resolve()), "-b", "-t", str(args.threads), "--python-exit-code", "1",
                 "-P", str(harness), "--", "--scene", str(scene), "--output", str(still), "--kind", "still_hd"],
                env=environment, stdout=log, stderr=subprocess.STDOUT, check=True,
            )
        results.append({"scene": name, "sceneSha256": digest(scene), "candidateImageSha256": digest(still),
                        "baselineImageSha256": case["imageSha256"]})
        print(f"{len(results)}/{len(cases)} {name}", flush=True)
    (output / "candidate-manifest.json").write_text(
        json.dumps({"workerSha256": digest(snapshot), "scenes": results}, indent=2), encoding="utf-8",
    )


if __name__ == "__main__":
    main()
