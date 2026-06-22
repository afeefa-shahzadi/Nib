import { NextRequest, NextResponse } from "next/server"
import * as cheerio from "cheerio"

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const url = searchParams.get("url")

  if (!url) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 })
  }

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
      },
    })
    
    if (!response.ok) {
      return NextResponse.json({ error: "Failed to fetch URL" }, { status: response.status })
    }

    const html = await response.text()
    const $ = cheerio.load(html)

    const title =
      $('meta[property="og:title"]').attr("content") ||
      $('meta[name="twitter:title"]').attr("content") ||
      $("title").text() ||
      ""

    const description =
      $('meta[property="og:description"]').attr("content") ||
      $('meta[name="twitter:description"]').attr("content") ||
      $('meta[name="description"]').attr("content") ||
      ""

    const image =
      $('meta[property="og:image"]').attr("content") ||
      $('meta[name="twitter:image"]').attr("content") ||
      ""

    const favicon =
      $('link[rel="apple-touch-icon"]').attr("href") ||
      $('link[rel="shortcut icon"]').attr("href") ||
      $('link[rel="icon"]').attr("href") ||
      "/favicon.ico"

    let resolvedImage = ""
    if (image) {
      try { resolvedImage = new URL(image, url).href } catch (e) {}
    }
    let resolvedFavicon = ""
    if (favicon) {
      try { resolvedFavicon = new URL(favicon, url).href } catch (e) {}
    }

    return NextResponse.json({
      title: title.trim(),
      description: description.trim(),
      image: resolvedImage.trim(),
      logo: resolvedFavicon.trim(),
      url,
    })
  } catch (error) {
    console.error("Link preview error:", error)
    return NextResponse.json({ error: "Failed to parse URL" }, { status: 500 })
  }
}
