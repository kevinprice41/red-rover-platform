#!/usr/bin/env python3
"""Fail when knowledge or Bedrock identity still binds a namespace other than foundations."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IAC = ROOT / "iac"


def read(name: str) -> str:
    return (IAC / name).read_text()


def main() -> int:
    errors: list[str] = []
    knowledge = read("eks-knowledge.yaml")
    bedrock = read("bedrock.yaml")
    eks_root = read("eks-root.yaml")
    workload = read("eks-workload-identity.yaml")

    if knowledge.count("aws:RequestTag/kubernetes-namespace: foundations") != 3:
        errors.append("eks-knowledge.yaml must bind all three roles to foundations")
    if knowledge.count("Namespace: foundations") != 3:
        errors.append("eks-knowledge.yaml must associate all three accounts in foundations")
    if "kubernetes-namespace: knowledge" in knowledge or "Namespace: knowledge" in knowledge:
        errors.append("eks-knowledge.yaml still binds namespace knowledge")

    if "aws:RequestTag/kubernetes-namespace: foundations" not in bedrock:
        errors.append("bedrock.yaml must bind model-gateway to foundations")
    if "Namespace: foundations" not in bedrock:
        errors.append("bedrock.yaml must associate model-gateway in foundations")
    if "kubernetes-namespace: inference" in bedrock or "Namespace: inference" in bedrock:
        errors.append("bedrock.yaml still binds namespace inference")
    if "Value: foundations" not in bedrock:
        errors.append("bedrock.yaml GatewayNamespace output must be foundations")

    if "Default: solutions" in eks_root or "Default: solutions" in workload:
        errors.append("SolutionNamespace still defaults to solutions")
    if "Default: foundations" not in eks_root or "Default: foundations" not in workload:
        errors.append("SolutionNamespace must default to foundations")
    for name, text in (("eks-root.yaml", eks_root), ("eks-workload-identity.yaml", workload)):
        if "AllowedValues:\n      - foundations" not in text:
            errors.append(f"{name} SolutionNamespace must allow only foundations")
        if "AllowedValues:\n      - foundations\n      - " in text:
            errors.append(f"{name} SolutionNamespace allows a namespace other than foundations")

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("namespace identity checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
