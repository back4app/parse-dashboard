// The test page sends nothing to analytics: the same names as lib/amplitudeEvents, doing nothing.
export const AmplitudeEvent = new Proxy({}, { get: (target, name) => String(name) });
export const getPageViewName = () => null;
export const initializeAmplitude = () => {};
export const amplitudeLogEvent = () => {};
export default { amplitudeLogEvent };
