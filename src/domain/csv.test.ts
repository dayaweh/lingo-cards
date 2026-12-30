import type { CardInput } from '../api/types'
import { readCsv, toCard, writeCsv } from './csv'

const card = (front: string, change: Partial<CardInput> = {}): CardInput => ({
  front,
  back: '',
  example: '',
  exampleTranslation: '',
  notes: '',
  tags: [],
  ...change,
})
const cells = (text: string) => readCsv(text).rows.map((r) => r.cells)
const cards = (text: string) => {
  const file = readCsv(text)
  return file.rows.map((r) => toCard(r, file.columns, file.own))
}

describe('leitura', () => {
  it.each([',', ';', '\t'])('separador %j', (s) => {
    expect(cells(`a${s}b\nc${s}d`)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })
  it.each(['\n', '\r\n', '\r'])('quebra de linha %j, com linhas vazias contadas', (n) => {
    const { rows } = readCsv(['a;b', '', ' ; ', 'c;d', ''].join(n))
    expect(rows.map((r) => [r.line, ...r.cells])).toEqual([
      [1, 'a', 'b'],
      [4, 'c', 'd'],
    ])
  })
  it('aspas com separador, quebra de linha e aspas duplicadas', () => {
    expect(cells('"a;b";"diz ""oi"""\r\n"x\r\ny"; "z" \r\n"";c')).toEqual([
      ['a;b', 'diz "oi"'],
      ['x\ny', 'z '],
      ['', 'c'],
    ])
  })
  it('aspas no meio do texto são texto', () => {
    expect(cells('5" pipe;cano\n"Hi" there;oi')).toEqual([
      ['5" pipe', 'cano'],
      ['Hi there', 'oi'],
    ])
  })
  it('aspas sem fechar estragam só a própria linha', () => {
    const { rows } = readCsv('a;b\r\n"c;d\r\ne;f\r\n')
    expect(rows).toEqual([
      { line: 1, cells: ['a', 'b'], broken: false },
      { line: 2, cells: ['"c', 'd'], broken: true },
      { line: 3, cells: ['e', 'f'], broken: false },
    ])
    expect(readCsv('"a').rows).toEqual([{ line: 1, cells: ['"a'], broken: true }])
  })
  it('aspas sem fechar não juntam linhas até a aspa de outra célula', () => {
    expect(readCsv('"Hello;Olá\nBye;Tchau\n"Thanks";Obrigado').rows).toEqual([
      { line: 1, cells: ['"Hello', 'Olá'], broken: true },
      { line: 2, cells: ['Bye', 'Tchau'], broken: false },
      { line: 3, cells: ['Thanks', 'Obrigado'], broken: false },
    ])
  })
  it('colunas a menos ou a mais', () => {
    expect(cards('a;b\nc\nd;e;f;g')).toEqual([card('a', { back: 'b' }), card('c'), card('d', { back: 'e' })])
    expect(readCsv('a;b\nc;d;e').width).toBe(3)
  })
  it('vazio e BOM', () => {
    for (const text of ['', '\ufeff', '\n\n', ' ; ;\n']) expect(readCsv(text)).toMatchObject({ rows: [], header: null })
    expect(cells('\ufeffa;b')).toEqual([['a', 'b']])
  })
  it('linha "sep=" do Excel', () => {
    expect(readCsv('sep=|\r\na|b').rows).toEqual([{ line: 2, cells: ['a', 'b'], broken: false }])
  })
  it('muitas colunas não travam a tela', () => {
    expect(readCsv(','.repeat(1000) + 'a\n' + 'b,'.repeat(1000)).width).toBe(26)
  })
})

describe('separador', () => {
  it('vírgula na frase não vence o ponto e vírgula', () => {
    expect(cells('Hi, Ann;Oi, Ana\nWell, yes, sure;Bem, sim\nOk;Certo')[1]).toEqual(['Well, yes, sure', 'Bem, sim'])
  })
  it('ponto e vírgula na frase não vence a vírgula', () => {
    expect(cells('Wait; stop,Espere\nGo,Vá\nRun,Corra')[0]).toEqual(['Wait; stop', 'Espere'])
  })
  it('lista de uma coluna com vírgula em poucas frases', () => {
    expect(cells('Hello, Ann\nGood morning\nThanks')).toEqual([['Hello, Ann'], ['Good morning'], ['Thanks']])
  })
  it('poucas linhas com verso', () => {
    expect(cells('a;b\nc\nd\ne')[0]).toEqual(['a', 'b'])
  })
  it('o cabeçalho decide', () => {
    expect(cells('frente;verso\nHi, Ann;Oi\nBye, Bob;Tchau\nYes, sir')[2]).toEqual(['Yes, sir'])
  })
})

describe('cabeçalho', () => {
  it('em português, em qualquer ordem, com maiúsculas e acentos', () => {
    const file = readCsv('Tema,TRADUÇÃO, Frase ,Tradução do exemplo,exemplo,Observações\nviagem,Oi,Hi,Oi.,Hi.,x')
    expect(file.header).toEqual(['Tema', 'TRADUÇÃO', 'Frase', 'Tradução do exemplo', 'exemplo', 'Observações'])
    expect(toCard(file.rows[0]!, file.columns, file.own)).toEqual(
      card('Hi', { back: 'Oi', tags: ['viagem'], example: 'Hi.', exampleTranslation: 'Oi.', notes: 'x' }),
    )
    expect(file.rows[0]!.line).toBe(2)
  })
  it('em inglês', () => {
    expect(cards('back,example_translation,front,tags\nOi,E,Hi,"a, b"')).toEqual([
      card('Hi', { back: 'Oi', exampleTranslation: 'E', tags: ['a', 'b'] }),
    ])
  })
  it('sem cabeçalho, a primeira linha é um cartão', () => {
    for (const first of ['Hi;Oi', 'word;palavra', 'question', 'example;exemplo'])
      expect(readCsv(`${first}\nx;y`)).toMatchObject({ header: null, columns: { front: 0 } })
  })
  it('frente com nome desconhecido fica na primeira coluna livre', () => {
    expect(readCsv('tradução;sueco;tema\na;b;c').columns).toMatchObject({ back: 0, front: 1, tags: 2 })
  })
})

describe('ida e volta', () => {
  const all: CardInput[] = [
    card('Olá, ação; "aspas"', {
      back: 'linha 1\nlinha 2\n\nlinha 4',
      example: '"',
      exampleTranslation: 'ñ ß 日本語 🙂',
      notes: 'tab\taqui',
      tags: ['conversa', 'É assim', 'a;b', 'c|d', '=e'],
    }),
    ...['=1+1', '+5', '-ing', '@casa', "'=x", "''-y", "'tis", '- Oi.\n- Olá.', '""', ';', '\\', 'a"b'].map((text) =>
      card(text, { back: text, notes: text }),
    ),
    card('frente', { back: 'verso' }),
    card('sep=,'),
  ]
  it('devolve o mesmo conteúdo', () => {
    expect(cards(writeCsv(all))).toEqual(all)
  })
  it('também depois de o Excel trocar o separador', () => {
    const simple = [card('=a', { back: 'b', tags: ['x', 'y'] }), card('c')]
    expect(cards(writeCsv(simple).replaceAll(';', '\t'))).toEqual(simple)
  })
  it('nenhuma célula começa como fórmula', () => {
    for (const row of readCsv(writeCsv(all)).rows) for (const cell of row.cells) expect(cell).not.toMatch(/^[=+\-@]/)
  })
  it('baralho vazio e formato do arquivo', () => {
    expect(writeCsv([])).toBe('\ufeffFrente;Verso;Exemplo;Tradução do exemplo;Notas;Tags\r\n')
    expect(cards(writeCsv([]))).toEqual([])
  })
  it('apóstrofo de outros programas fica como está', () => {
    expect(cards("front;back\n'-ing;x")[0]!.front).toBe("'-ing")
  })
  it('textos aleatórios', () => {
    const pieces = ['"', ';', ',', '\n', "'", '=', '-', ' ', 'á', 'b', '\t', '|', '""', '\n\n']
    let seed = 7
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const text = () =>
      Array.from({ length: next(8) }, () => pieces[next(pieces.length)])
        .join('')
        .trim()
    const random = Array.from({ length: 2000 }, () =>
      card(`${text()}x`.trim(), { back: text(), example: text(), exampleTranslation: text(), notes: text() }),
    )
    expect(cards(writeCsv(random))).toEqual(random)
  })
})
