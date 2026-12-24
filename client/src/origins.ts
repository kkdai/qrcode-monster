/** Addresses whose card, event and backup QR codes are this game's own. The server may list more than one. */
let listed: string[] = []

export function setOfficialOrigins(origins: string[]) {
  listed = origins
}

export const officialOrigins = () => [location.origin, ...listed]

/** False until the server names its addresses, so that an unconfigured one behaves as before. */
export const originsListed = () => listed.length > 0
