import type { Handle, RemixNode } from "remix/component";

import type { ChromeLink, Section } from "#app/ui/chrome.tsx";

import { routes } from "#app/routes.ts";
import { Chrome } from "#app/ui/chrome.tsx";
import { Theme } from "#app/ui/theme.tsx";
import { stylesheetHref } from "#app/utils/assets.ts";

export interface DocumentProps {
    title: string;
    section?: Section;
    children?: RemixNode;
}

const NAVIGATION: ChromeLink[] = [
    { section: "behavior", label: "Behavior", href: routes.home.href() },
    { section: "inventory", label: "Availability", href: routes.inventory.href() },
    { section: "history", label: "History", href: routes.runs.index.href() },
    { section: "compare", label: "Compare", href: routes.compare.href() },
];

export function Document(handle: Handle<DocumentProps>) {
    return () => {
        let { title, section, children } = handle.props;
        return (
            <html lang="en">
                <head>
                    <meta charSet="utf-8" />
                    <meta content="width=device-width, initial-scale=1" name="viewport" />
                    <title>{`${title} · Bento Node compatibility`}</title>
                    <Theme />
                    <link href={stylesheetHref} rel="stylesheet" />
                </head>
                <body>
                    <Chrome homeHref={routes.home.href()} navigation={NAVIGATION} section={section}>
                        {children}
                    </Chrome>
                </body>
            </html>
        );
    };
}
