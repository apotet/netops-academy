import { useMemo, useState } from 'react';

function ipToInt(octets: readonly [number, number, number, number]): number {
  return (
    ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0
  );
}

function intToIp(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join('.');
}

function intToBinaryOctets(value: number): string[] {
  return [
    ((value >>> 24) & 255).toString(2).padStart(8, '0'),
    ((value >>> 16) & 255).toString(2).padStart(8, '0'),
    ((value >>> 8) & 255).toString(2).padStart(8, '0'),
    (value & 255).toString(2).padStart(8, '0'),
  ];
}

const PRESETS: ReadonlyArray<{ label: string; ip: [number, number, number, number]; prefix: number }> = [
  { label: '192.168.10.42/24', ip: [192, 168, 10, 42], prefix: 24 },
  { label: '192.168.40.75/26', ip: [192, 168, 40, 75], prefix: 26 },
  { label: '10.20.4.130/25', ip: [10, 20, 4, 130], prefix: 25 },
  { label: '172.16.12.9/30', ip: [172, 16, 12, 9], prefix: 30 },
];

export function SubnetWorkbench() {
  const [octets, setOctets] = useState<[number, number, number, number]>([192, 168, 40, 75]);
  const [prefix, setPrefix] = useState<number>(26);

  const calc = useMemo(() => {
    const ipInt = ipToInt(octets);
    const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const networkInt = (ipInt & maskInt) >>> 0;
    const broadcastInt = (networkInt | (~maskInt >>> 0)) >>> 0;
    const totalAddresses = Math.pow(2, 32 - prefix);
    const usableHosts = prefix >= 31 ? (prefix === 31 ? 2 : 1) : Math.max(0, totalAddresses - 2);
    const firstUsable = prefix >= 31 ? networkInt : (networkInt + 1) >>> 0;
    const lastUsable = prefix >= 31 ? broadcastInt : (broadcastInt - 1) >>> 0;

    return {
      mask: intToIp(maskInt),
      network: intToIp(networkInt),
      broadcast: intToIp(broadcastInt),
      range: `${intToIp(firstUsable)} — ${intToIp(lastUsable)}`,
      totalAddresses,
      usableHosts,
      bits: intToBinaryOctets(ipInt),
    };
  }, [octets, prefix]);

  const updateOctet = (index: number, raw: string) => {
    const parsed = Math.max(0, Math.min(255, Number.parseInt(raw, 10) || 0));
    setOctets((prev) => {
      const next = [...prev] as [number, number, number, number];
      next[index] = parsed;
      return next;
    });
  };

  return (
    <div className="subnet-workbench" aria-label="Интерактивный разбор префикса CIDR">
      <div className="subnet-workbench-head">
        <div>
          <span className="mono-meta">Интерактивная схема · IPv4 CIDR</span>
          <h3>Граница сети и хостовой части в 32 битах</h3>
        </div>
        <div className="subnet-presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="toolbar-btn btn-xs"
              onClick={() => {
                setOctets(preset.ip);
                setPrefix(preset.prefix);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="subnet-controls">
        <div className="octet-group">
          <span className="control-label">IPv4-адрес узла</span>
          <div className="octet-inputs">
            {octets.map((val, idx) => (
              <label key={idx} className="octet-field">
                <span className="sr-only">Октет {idx + 1}</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={val}
                  onChange={(event) => updateOctet(idx, event.target.value)}
                />
              </label>
            ))}
          </div>
        </div>

        <label className="prefix-slider">
          <span className="control-label">
            Длина префикса: <strong>/{prefix}</strong> (маска {calc.mask})
          </span>
          <input
            type="range"
            min={16}
            max={30}
            value={prefix}
            onChange={(event) => setPrefix(Number(event.target.value))}
          />
          <span className="slider-ticks">
            <span>/16</span>
            <span>/24</span>
            <span>/26</span>
            <span>/30</span>
          </span>
        </label>
      </div>

      <div className="bit-grid" aria-label="Двоичное представление 32 бит адреса">
        {calc.bits.map((octetBits, octetIdx) => (
          <div key={octetIdx} className="bit-octet">
            <div className="bit-octet-label">
              Октет {octetIdx + 1} · {octets[octetIdx]}
            </div>
            <div className="bit-cells">
              {octetBits.split('').map((bit, bitIdx) => {
                const globalPos = octetIdx * 8 + bitIdx;
                const isNetwork = globalPos < prefix;
                return (
                  <span
                    key={bitIdx}
                    className={`bit-cell ${isNetwork ? 'is-network' : 'is-host'}`}
                    title={isNetwork ? 'Бит сети' : 'Бит хоста'}
                  >
                    {bit}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="bit-legend">
        <span>
          <strong>Сетевые биты ({prefix})</strong> — неизменны для всех хостов подсети
        </span>
        <span>
          <strong>Хостовые биты ({32 - prefix})</strong> — адресация узлов внутри сегмента
        </span>
      </div>

      <dl className="subnet-results">
        <div>
          <dt>Адрес сети</dt>
          <dd>{calc.network}/{prefix}</dd>
        </div>
        <div>
          <dt>Широковещательный</dt>
          <dd>{calc.broadcast}</dd>
        </div>
        <div>
          <dt>Диапазон хостов</dt>
          <dd>{calc.range}</dd>
        </div>
        <div>
          <dt>Рабочих хостов</dt>
          <dd>
            {calc.usableHosts.toLocaleString('ru-RU')} (из {calc.totalAddresses.toLocaleString('ru-RU')})
          </dd>
        </div>
      </dl>
    </div>
  );
}
