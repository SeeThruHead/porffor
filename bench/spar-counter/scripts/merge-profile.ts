const [countsFile, outFile] = Bun.argv.slice(2)

const sites: ReadonlyArray<string> = await Bun.file(`${countsFile}.sites.json`).json()
const lines = (await Bun.file(countsFile).text()).trim().split("\n")

const profile = lines
  .map((line) => line.split(" ").map(Number))
  .reduce<Record<string, Record<string, number>>>(
    (all, [site, type, count]) => ({ ...all, [sites[site]]: { ...all[sites[site]], [type]: count } }),
    {},
  )

await Bun.write(outFile, JSON.stringify(profile, null, 1))

const kinds = Object.keys(profile).reduce<Record<string, number>>((sums, key) => ({ ...sums, [key.split(":")[0]]: (sums[key.split(":")[0]] ?? 0) + 1 }), {})
const mono = Object.values(profile).filter((counts) => Object.keys(counts).length === 1).length
console.log(`sites hit: ${Object.keys(profile).length} of ${sites.length}, one type only: ${mono}`, kinds)
