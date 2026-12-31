# Red Rover platform documentation

Current-state implementation, operator setup, and cost estimates.

## Start here

| If you need to… | Open |
| --- | --- |
| Understand the current platform | [Implementation](implementation/README.md) |
| Install an organization and the first environment | [Setup](setup/README.md) |
| Follow the page-by-page path through the first network | [Guide](setup/guide/README.md) |
| Open a numbered runbook | [Modules](setup/modules/README.md) |
| Estimate AWS cost | [Infrastructure cost](infrastructure-cost.md) |
| See the drawings | [Visuals](visuals/README.md) |

## Layout

```text
.docs/
  implementation/     current state of the repository
  setup/              guide, module runbooks, and operator scripts
  visuals/            shared drawings
  infrastructure-cost.md
```

CloudFormation templates stay in `modules/` at the repository root.
