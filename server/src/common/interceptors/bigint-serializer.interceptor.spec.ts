import { firstValueFrom, of } from 'rxjs';
import { BigIntSerializerInterceptor } from './bigint-serializer.interceptor';

describe('BigIntSerializerInterceptor', () => {
  const interceptor = new BigIntSerializerInterceptor();

  const runInterceptor = async (payload: unknown) => {
    const out = await firstValueFrom(
      interceptor.intercept({} as any, { handle: () => of(payload) }),
    );
    return JSON.parse(JSON.stringify(out));
  };

  it('preserves shared non-circular object and array references across sibling properties', async () => {
    const sharedHost = { id: 'cur-1', fullName: 'Dilnaz Curator', isActive: true };
    const sharedSlot = { id: 'slot-1', hostId: 'cur-1', available: true };
    const sharedSlots = [sharedSlot];
    const sharedDates = [{ date: '2026-12-28', availableCount: 1 }];

    const wire = await runInterceptor({
      host: sharedHost,
      dates: sharedDates,
      slots: sharedSlots,
      curatorSlots: {
        host: sharedHost,
        dates: sharedDates,
        slots: sharedSlots,
      },
      mentorSlots: {
        host: { id: 'men-1', fullName: 'Marcus Mentor', isActive: true },
        dates: [],
        slots: [],
      },
    });

    expect(wire.host).toEqual(sharedHost);
    expect(wire.curatorSlots.host).toEqual(sharedHost);
    expect(wire.curatorSlots.dates).toEqual(sharedDates);
    expect(wire.curatorSlots.slots).toEqual(sharedSlots);
    expect(wire.mentorSlots.host.fullName).toBe('Marcus Mentor');
  });

  it('still breaks true circular references safely without throwing and converts BigInt values', async () => {
    const cyclic: any = { id: 'root', size: BigInt(42) };
    cyclic.self = cyclic;

    const cyclicArr: any[] = [BigInt(7)];
    cyclicArr.push(cyclicArr);

    const wire = await runInterceptor({ cyclic, cyclicArr });

    expect(wire.cyclic.id).toBe('root');
    expect(wire.cyclic.size).toBe(42);
    expect(wire.cyclic.self).toBeUndefined();
    expect(wire.cyclicArr[0]).toBe(7);
    expect(wire.cyclicArr[1]).toBeNull();
  });
});
