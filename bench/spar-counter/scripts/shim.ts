const root = new URL("..", import.meta.url).pathname
const flags = await Bun.$`pkg-config --with-path=/usr/lib/pkgconfig --cflags --libs Qt6Widgets`.text()

await Bun.$`g++ -O2 -fPIC -shared -std=c++17 ${`${root}shim/qtshim.cpp`} -o ${`${root}dist/libqtshim.so`} ${{ raw: flags.trim() }}`
console.log("built dist/libqtshim.so")
