# Contributing to This Project

Thank you for your interest in contributing! This document outlines the process for contributing to our project.

## Getting Started

1. Fork the repository
2. Create a new branch for your feature or bug fix: `git checkout -b feature/your-feature-name`
3. Make your changes
4. Test your changes thoroughly
5. Commit your changes with clear, descriptive commit messages
6. Push to your fork
7. Submit a Pull Request

## Pull Request Guidelines

- Ensure your PR addresses a specific issue or adds value to the project
- Include a clear description of the changes
- Keep changes focused and atomic
- Follow existing code style and conventions
- Include tests if applicable
- Update documentation as needed

## Code Style

- Run `bun lint` to check the code. It runs Oxlint and Oxfmt through Ultracite, and it also does the type check. `bun lint:fix` applies the automatic corrections.
- Do not write code comments: the `comments/no-comments` lint rule rejects them. Put the reason in a name, a test, an ADR or an issue.
- The rule permits tool directives and `SAFETY:` comments. A directive that suppresses a check must give its reason, for example `oxlint-disable-next-line <rule> -- <reason>`.
- Use meaningful variable and function names

## Reporting Issues

- Use the GitHub issue tracker
- Check if the issue already exists before creating a new one
- Provide a clear description of the issue
- Include steps to reproduce if applicable
- Add relevant labels

## Questions or Need Help?

Feel free to open an issue for questions. We're here to help!

## Code of Conduct

Please note that this project follows a Code of Conduct. By participating, you are expected to uphold this code.

Thank you for contributing!
