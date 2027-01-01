# あいのて合戦 オンライン対戦版

タップだけで遊ぶ、1対1の対戦リズムゲームです。遊びは6つ。友達には招待リンクか合言葉、知らない人とは「だれかと対戦」でつながります。

## インターネットに公開する(GitHub と Render)

1. [GitHub](https://github.com/new) で新しいリポジトリ `ainote-gassen` を作る
2. 「uploading an existing file」を押し、このフォルダの中身を全部ドラッグして「Commit changes」を押す(`public` はフォルダのまま。`node_modules` は不要)
3. [Render](https://dashboard.render.com/) で「+ New」→「Blueprint」を選び、`ainote-gassen` の「Connect」を押して進める
4. 「Live」になったら、表示された `https://〜.onrender.com` を友達に送る

無料プランは15分使われないと止まり、次に開くときに1分ほどかかります。サーバーは1台で動かしてください。

## パソコンで試す

[Node.js](https://nodejs.org/) を入れ、このフォルダで `npm install`、`npm start` の順に実行します。同じWi-Fiのスマホからは、表示された `http://192.168.〜:3000` で開けます。

やり取りするのは名前・ハンコの字・選んだ姿と遊び・得点だけです。会話の機能はなく、サーバーには何も保存しません。タップ音は VCSL(CC0)の録音を使っています。
