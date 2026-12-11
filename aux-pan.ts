type DeskState = ReadonlyMap<string, unknown>;

// A linked bus names its adjacent partner and both buses carry an L/R role.
// A partially received link change must not be treated as a mono assignment.
export function auxMembers(state: DeskState, bus: number): number[] {
    const prefix = 'a.' + bus + '.';
    const role = state.get(prefix + 'linkedLR');
    const link = state.get(prefix + 'linked');
    if (role === 0 && link === '') {
        const claimed=[bus-1,bus+1].some(n => n>=0 && state.get('a.'+n+'.linked')===prefix);
        return claimed ? [] : [bus];
    }
    if (role !== 1 && role !== 2) return [];
    const other = role === 1 ? bus + 1 : bus - 1;
    if (other < 0 || link !== 'a.' + other + '.' ||
        state.get('a.' + other + '.linked') !== prefix ||
        state.get('a.' + other + '.linkedLR') !== (role === 1 ? 2 : 1)) return [];
    return role === 1 ? [bus,other] : [other,bus];
}

export function auxPanState(state: DeskState, channel: number, bus: number) {
    const members = auxMembers(state,bus);
    if (members.length !== 2) return;
    const source = 'i.' + (channel-1) + '.';
    const [left,right] = members.map(n => source + 'aux.' + n + '.');
    const follow = state.get(left+'followpan');
    if ((follow !== 0 && follow !== 1) || follow !== state.get(right+'followpan')) return;
    const pan = state.get(follow ? source+'pan' : left+'pan');
    const valid = typeof pan === 'number' && Number.isFinite(pan) && pan >= 0 && pan <= 1;
    const value = valid && (follow || pan === state.get(right+'pan')) ? pan : undefined;
    return {follow: follow===1, value};
}
