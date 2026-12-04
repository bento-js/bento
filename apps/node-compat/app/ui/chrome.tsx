import type { Handle, RemixNode } from "remix/component";

import { css } from "remix/component";

import { theme } from "#app/ui/theme.tsx";

export type Section = "behavior" | "inventory" | "history" | "compare";

export interface ChromeLink {
    section: Section;
    label: string;
    href: string;
}

export interface ChromeProps {
    homeHref: string;
    navigation: readonly ChromeLink[];
    section?: Section;
    children?: RemixNode;
}

// Shared by the server-rendered local document and the static public snapshot viewer.
export function Chrome(handle: Handle<ChromeProps>) {
    return () => {
        let { homeHref, navigation, section, children } = handle.props;
        return (
            <>
                <a href="#main" mix={skipLinkStyle}>
                    Skip to content
                </a>
                <header mix={headerStyle}>
                    <div mix={barStyle}>
                        <a href={homeHref} mix={brandStyle}>
                            Bento <span mix={brandDetailStyle}>Node compatibility</span>
                        </a>
                        <nav aria-label="Dashboard">
                            <ul mix={navListStyle}>
                                {navigation.map(item => (
                                    <li key={item.section}>
                                        <a
                                            aria-current={
                                                item.section === section ? "page" : undefined
                                            }
                                            href={item.href}
                                        >
                                            {item.label}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    </div>
                </header>
                <main id="main" mix={mainStyle} tabIndex={-1}>
                    {children}
                </main>
            </>
        );
    };
}

let skipLinkStyle = css({
    position: "absolute",
    left: theme.space.md,
    top: "-3rem",
    zIndex: 10,
    padding: `${theme.space.sm} ${theme.space.lg}`,
    backgroundColor: theme.surface.lvl0,
    border: `1px solid ${theme.colors.border.default}`,
    borderRadius: theme.radius.md,
    "&:focus": { top: theme.space.md },
});

let headerStyle = css({
    borderBottom: `1px solid ${theme.colors.border.subtle}`,
    backgroundColor: theme.surface.lvl1,
});

let barStyle = css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: `${theme.space.md} ${theme.space.xxl}`,
    maxWidth: "90rem",
    margin: "0 auto",
    padding: `${theme.space.lg} ${theme.space.xxl}`,
    "@media (max-width: 40rem)": {
        padding: `${theme.space.md} ${theme.space.xl}`,
    },
});

let brandStyle = css({
    color: theme.colors.text.primary,
    fontWeight: theme.fontWeight.semibold,
    textDecoration: "none",
    "&:hover": { color: theme.colors.text.primary },
});

let brandDetailStyle = css({
    color: theme.colors.text.muted,
    fontWeight: theme.fontWeight.normal,
});

let navListStyle = css({
    display: "flex",
    flexWrap: "wrap",
    gap: theme.space.sm,
    "& a": {
        display: "inline-block",
        padding: `${theme.space.sm} ${theme.space.lg}`,
        borderRadius: theme.radius.md,
        color: theme.colors.text.secondary,
        textDecoration: "none",
    },
    "& a:hover": {
        color: theme.colors.text.primary,
        backgroundColor: theme.surface.lvl2,
    },
    '& a[aria-current="page"]': {
        color: theme.colors.text.link,
        backgroundColor: theme.surface.lvl0,
        boxShadow: `inset 0 0 0 1px ${theme.colors.border.default}`,
        fontWeight: theme.fontWeight.medium,
    },
});

let mainStyle = css({
    display: "flex",
    flexDirection: "column",
    gap: theme.space.xxl,
    maxWidth: "90rem",
    margin: "0 auto",
    padding: `${theme.space.xxl} ${theme.space.xxl} ${theme.space.xxxl}`,
    "&:focus": { outline: "none" },
    "@media (max-width: 40rem)": {
        padding: `${theme.space.xl} ${theme.space.xl} ${theme.space.xxl}`,
    },
});
