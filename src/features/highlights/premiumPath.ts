/** The Premium page inside the current part of the app, so a party keeps running. */
export function premiumPath(pathname: string) {
	if (pathname.startsWith("/host/party")) return "/host/party/premium";
	if (pathname.startsWith("/party")) return "/party/premium";
	return "/premium";
}
