
import { useState, useEffect } from "react"
import { BrowserProvider, Contract, formatEther, parseEther } from "ethers"
import "./App.css"
import Vesting from "./contracts/Vesting.json"

const contractAddress = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512"

function App() {
  const [wallet, setWallet] = useState<string | null>(null)
  const [provider, setProvider] = useState<any>(null)
  const [signer, setSigner] = useState<any>(null)

  const [balance, setBalance] = useState<string | null>(null)
  const [network, setNetwork] = useState<string | null>(null)

  const [vestingAmount, setVestingAmount] = useState<string | null>(null)
  const [releasedAmount, setReleasedAmount] = useState<string | null>(null)
  const [claimable, setClaimable] = useState<string>("0")
  const [locked, setLocked] = useState<string>("0")

  const [claimInput, setClaimInput] = useState<string>("") // input field

  const [releasedPercent, setReleasedPercent] = useState<number>(0)
  const [claimablePercent, setClaimablePercent] = useState<number>(0)
  const [lockedPercent, setLockedPercent] = useState<number>(0)

  //  Connect Wallet
  const connectWallet = async () => {
    try {
      if (!window.ethereum) {
        alert("Please install MetaMask")
        return
      }

      const prov = new BrowserProvider(window.ethereum)
      setProvider(prov)

      // Request account access
      await prov.send("eth_requestAccounts", [])

      const signerObj = await prov.getSigner()
      setSigner(signerObj)

      const address = await signerObj.getAddress()
      setWallet(address)

      await loadData(prov, signerObj, address)
    } catch (error) {
      console.error("Connection error:", error)
    }
  }

  // Load vesting + balance + network
  const loadData = async (prov: any, signerObj: any, address: string) => {
    try {
      //  Get balance and network
      const balanceWei = await prov.getBalance(address)
      const networkData = await prov.getNetwork()

      // Fix for Hardhat network name
      let networkName = networkData.name
      if (networkData.chainId === 31337) networkName = "Hardhat"

      setBalance(formatEther(balanceWei))
      setNetwork(networkName)

      //Get vesting schedule from contract
      const contract = new Contract(contractAddress, Vesting.abi, signerObj)
      const schedule = await contract.VestingSchedules(address)

      // Convert all contract values to bigint (keep in wei for calculation)
      const vested: bigint = BigInt(schedule.amount)
      const released: bigint = BigInt(schedule.released)
      const start: bigint = BigInt(schedule.start)
      const cliff: bigint = BigInt(schedule.cliff)
      const duration: bigint = BigInt(schedule.duration)

      // 4Get current blockchain timestamp
      const currentBlock = await prov.getBlock("latest")
      const now: bigint = BigInt(currentBlock.timestamp)

      //  Calculate claimable and locked amounts
      let claimable: bigint
      let locked: bigint

      if (now < cliff) {
        // Cliff period not passed
        claimable = 0n
        locked = vested - released
      } else if (now >= start + duration) {
        // Vesting complete
        claimable = vested - released
        locked = 0n
      } else {
        // Linear vesting between cliff and end
        const timePassed = now - start
        const vestedNow = (vested * timePassed) / duration
        claimable = vestedNow - released
        if (claimable < 0n) claimable = 0n
        locked = vested - released - claimable
        if (locked < 0n) locked = 0n
      }
      // Calculate percentages
      let releasedP = 0
      let claimableP = 0
      let lockedP = 0

      if (vested > 0n) {
        releasedP = Number((released * 10000n) / vested) / 100
        claimableP = Number((claimable * 10000n) / vested) / 100
        lockedP = Number((locked * 10000n) / vested) / 100
      }

      // Safety clamp (avoid rounding overflow > 100)
      if (releasedP < 0) releasedP = 0
      if (claimableP < 0) claimableP = 0
      if (lockedP < 0) lockedP = 0

      setReleasedPercent(releasedP)
      setClaimablePercent(claimableP)
      setLockedPercent(lockedP)
      //  Update state (convert to human-readable string using formatEther)
      setVestingAmount(formatEther(vested))
      setReleasedAmount(formatEther(released))
      setClaimable(formatEther(claimable))
      setLocked(formatEther(locked))
    } catch (err) {
      console.error("Load data error:", err)
    }
  }

  // Claim tokens
  const claimTokens = async () => {
    if (!signer || !wallet || !provider) return
    if (!claimInput || Number(claimInput) <= 0) {
      alert("Enter a valid amount to claim")
      return
    }

    try {
      const contract = new Contract(contractAddress, Vesting.abi, signer)

      // Convert input to wei
      const amountWei = parseEther(claimInput)

      const tx = await contract.release(amountWei)
      await tx.wait()
      console.log("Tokens claimed!")


      await loadData(provider, signer, wallet)
      setClaimInput("") // clear input
    } catch (err: any) {
      if (err?.error?.message) console.error("Claim reverted:", err.error.message)
      else console.error("Claim error:", err)
    }
  }

  // Auto reconnect if already connected
  useEffect(() => {
    const checkConnection = async () => {
      if (!window.ethereum) return
      const prov = new BrowserProvider(window.ethereum)
      const accounts = await prov.send("eth_accounts", [])
      if (accounts.length > 0) {
        const signerObj = await prov.getSigner()
        setProvider(prov)
        setSigner(signerObj)
        setWallet(accounts[0])
        await loadData(prov, signerObj, accounts[0])
      }
    }
    checkConnection()
  }, [])

  // Auto-refresh vesting info every 10 seconds
  useEffect(() => {
    if (!wallet || !provider || !signer) return;

    const interval = setInterval(() => {
      loadData(provider, signer, wallet);
    }, 30000);

    return () => clearInterval(interval);
  }, [wallet, provider, signer]);

  return (
    <div style={{ padding: "40px", fontFamily: "sans-serif" }}>
      <h1>Token Vesting DApp</h1>

      {wallet ? (
        <>
          <p><strong>Connected:</strong> {wallet}</p>
          <p><strong>Balance:</strong> {balance} ETH</p>
          <p><strong>Network:</strong> {network}</p>

          <hr />

          <h2>Vesting Info</h2>
          <p><strong>Total Vested:</strong> {vestingAmount}</p>
          <p><strong>Released:</strong> {releasedAmount}</p>
          <p><strong>Claimable:</strong> {claimable}</p>
          <p><strong>Locked:</strong> {locked}</p>
          <h3>Vesting Visualizer</h3>

          <div
            style={{
              display: "flex",
              width: "100%",
              height: "30px",
              borderRadius: "15px",
              overflow: "hidden",
              backgroundColor: "#eee",
              marginBottom: "10px"
            }}
          >
            {/* Released - Green */}
            <div
              style={{
                width: `${releasedPercent}%`,
                backgroundColor: "#4CAF50",
                transition: "width 0.5s ease"
              }}
            />

            {/* Claimable - Yellow */}
            <div
              style={{
                width: `${claimablePercent}%`,
                backgroundColor: "#FFC107",
                transition: "width 0.5s ease"
              }}
            />

            {/* Locked - Blue */}
            <div
              style={{
                width: `${lockedPercent}%`,
                backgroundColor: "#2196F3",
                transition: "width 0.5s ease"
              }}
            />
          </div>

          <p>
            🟢 Released: {releasedPercent.toFixed(2)}% |
            🟡 Claimable: {claimablePercent.toFixed(2)}% |
            🔵 Locked: {lockedPercent.toFixed(2)}%
          </p>
          <hr />

          <h3>Claim Tokens</h3>
          <input
            type="number"
            placeholder="Amount to claim"
            value={claimInput}
            onChange={(e) => setClaimInput(e.target.value)}
            style={{ marginRight: "10px" }}
          />
          <button onClick={claimTokens}>Claim</button>
        </>
      ) : (
        <button onClick={connectWallet}>Connect Wallet</button>
      )}
    </div>
  )

}

export default App