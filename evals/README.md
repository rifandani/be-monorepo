# Agent eval

Real Claude Code runs do the tasks that agents failed in this repo. Then the CI checks grade the result.

```bash
node evals/run.ts --ref HEAD --name before # the last commit
node evals/run.ts --name after             # with your uncommitted changes
node evals/run.ts adr-change --repeat 3    # one case, three runs
node evals/run.ts --holdout                # cases not used for tuning
node evals/regrade.ts evals/results/<run>  # grade saved patches again, no quota
```

Run it outside the sandbox of an agent. It uses your Claude quota: `--max-usage 0.8` starts nothing new above 80%.

| To change | Edit |
| --- | --- |
| Instructions, skills, hooks | The real files in this repo |
| System prompt | [append-system-prompt.md](environment/append-system-prompt.md) |
| Sandbox and fake `gh` | [environment/](environment/) |
| A task and its checks | `cases/<id>.ts` |

The agent cannot see `evals/` or the Git history. It does get your `~/.claude/CLAUDE.md`.

Results go to `results/`, which Git ignores: transcripts can hold private data. Read the transcript of a failed check before you change a rule, because the check can be wrong.
