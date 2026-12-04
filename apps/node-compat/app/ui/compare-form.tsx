import type { Handle } from "remix/component";

import { css } from "remix/component";

import type { FilterOption } from "#app/ui/filters.tsx";

import { theme } from "#app/ui/theme.tsx";

export interface CompareFormProps {
    action: string;
    options: FilterOption[];
    current: string;
    previous: string;
}

export function CompareForm(handle: Handle<CompareFormProps>) {
    return () => {
        let { action, options, current, previous } = handle.props;
        return (
            <form action={action} aria-label="Choose runs" method="get" mix={formStyle}>
                <label htmlFor="compare-previous">Baseline run</label>
                <select defaultValue={previous} id="compare-previous" name="previous">
                    {options.map(option => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
                <label htmlFor="compare-current">Current run</label>
                <select defaultValue={current} id="compare-current" name="current">
                    {options.map(option => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
                <button type="submit">Compare</button>
            </form>
        );
    };
}

let formStyle = css({
    display: "grid",
    gridTemplateColumns: "max-content minmax(0, 40rem)",
    alignItems: "center",
    gap: `${theme.space.md} ${theme.space.lg}`,
    "& label": {
        color: theme.colors.text.secondary,
        fontSize: theme.fontSize.sm,
        fontWeight: theme.fontWeight.medium,
    },
    "& select": {
        height: theme.control.height,
        width: "100%",
        padding: `0 ${theme.space.md}`,
        backgroundColor: theme.surface.lvl0,
        border: `1px solid ${theme.colors.border.default}`,
        borderRadius: theme.radius.md,
    },
    "& button": {
        gridColumn: "2",
        justifySelf: "start",
        height: theme.control.height,
        padding: `0 ${theme.space.xl}`,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.action.background,
        color: theme.colors.action.foreground,
        fontWeight: theme.fontWeight.medium,
        cursor: "pointer",
    },
    "& button:hover": {
        backgroundColor: theme.colors.action.backgroundHover,
    },
    "@media (max-width: 40rem)": {
        gridTemplateColumns: "minmax(0, 1fr)",
        "& button": { gridColumn: "1" },
    },
});
