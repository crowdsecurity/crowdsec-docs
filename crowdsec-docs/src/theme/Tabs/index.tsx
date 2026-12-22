import CIcon from "@coreui/icons-react";
import {
	sanitizeTabsChildren,
	TabsProvider,
	useScrollPositionBlocker,
	useTabs,
	useTabsContextValue,
} from "@docusaurus/theme-common/internal";
import useIsBrowser from "@docusaurus/useIsBrowser";
import clsx from "clsx";
import React, { type ReactNode } from "react";

// Since Docusaurus 3.10, tab state lives in a context (TabsProvider) that TabItem reads itself.
const TabList = ({ className }: { className?: string }): React.JSX.Element => {
	const { block, selectedValue, selectValue, tabValues: rawTabValues } = useTabs();
	// Our <Tabs values> entries carry an extra `icon` (see src/components/formatted-tabs.tsx).
	const tabValues = rawTabValues as ReadonlyArray<(typeof rawTabValues)[number] & { icon?: string | string[] }>;
	const tabRefs = [];
	const { blockElementScrollPositionUntilNextRender } = useScrollPositionBlocker();
	const handleTabChange = (event) => {
		const newTab = event.currentTarget;
		const newTabIndex = tabRefs.indexOf(newTab);
		const newTabValue = tabValues[newTabIndex].value;
		if (newTabValue !== selectedValue) {
			blockElementScrollPositionUntilNextRender(newTab);
			selectValue(newTabValue);
		}
	};
	const handleKeydown = (event) => {
		let focusElement = null;
		switch (event.key) {
			case "Enter": {
				handleTabChange(event);
				break;
			}
			case "ArrowRight": {
				const nextTab = tabRefs.indexOf(event.currentTarget) + 1;
				focusElement = tabRefs[nextTab] ?? tabRefs[0];
				break;
			}
			case "ArrowLeft": {
				const prevTab = tabRefs.indexOf(event.currentTarget) - 1;
				focusElement = tabRefs[prevTab] ?? tabRefs[tabRefs.length - 1];
				break;
			}
			default:
				break;
		}
		focusElement?.focus();
	};
	return (
		<div
			role="tablist"
			aria-orientation="horizontal"
			className={clsx(
				"tabs",
				{
					"tabs--block": block,
				},
				className
			)}
		>
			{tabValues.map(({ value, label, attributes, icon }) => (
				<div
					role="tab"
					tabIndex={selectedValue === value ? 0 : -1}
					aria-selected={selectedValue === value}
					key={value}
					ref={(tabControl) => {
						tabRefs.push(tabControl);
					}}
					onKeyDown={handleKeydown}
					onClick={handleTabChange}
					{...attributes}
					className={clsx("tabs__item !mt-0", attributes?.className, {
						"tabs__item--active": selectedValue === value,
					})}
				>
					<span className="flex gap-2 items-center">
						{!!icon && <CIcon icon={icon} size="lg" />} {label ?? value}
					</span>
				</div>
			))}
		</div>
	);
};
function TabsContainer({ className, children }: { className?: string; children: ReactNode }) {
	return (
		<div
			className={clsx("tabs-container")}
			style={{
				marginBottom: "var(--ifm-leading)", // Ensure the tabs container has a bottom margin to avoid overlap with the content below
			}}
		>
			<TabList className={className} />
			{/* TabItem hides itself (or renders nothing when lazy) based on the selected value */}
			<div className="margin-top--md">{children}</div>
		</div>
	);
}
export default function Tabs(props) {
	const isBrowser = useIsBrowser();
	const value = useTabsContextValue(props);
	return (
		<TabsProvider
			value={value}
			// Remount tabs after hydration
			// Temporary fix for https://github.com/facebook/docusaurus/issues/5653
			key={String(isBrowser)}
		>
			<TabsContainer className={props.className}>{sanitizeTabsChildren(props.children)}</TabsContainer>
		</TabsProvider>
	);
}
