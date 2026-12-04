# Echo Crossing

An original browser puzzle. Record steps in the upper echo layer, then walk the same numberless beats in the live layer beside the sealed path. Both actors must stand on their assigned plate together to open the live gate for the next move. An echo holds its final square while you continue. Live movement into a closed door consumes a beat. Undo rewinds the current run and keeps the sealed recording. Refresh restores play from saved commands.

Run `python3 -m http.server 21389 --bind 127.0.0.1` here and open `http://127.0.0.1:21389/`. Run `node --test --test-reporter=tap` to check rules and persistence. There are no runtime packages or imported assets.
